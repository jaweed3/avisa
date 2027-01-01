import { getDb } from "../../db/client";
import {
  claimPendingOutbox,
  insertOutboxMessage,
  markOutboxFailed,
  markOutboxSent,
  OUTBOX_MAX_ATTEMPTS,
  requeueOutbox,
} from "../../db/repo/outbox";
import { findPartnerPhone } from "../../db/repo/partners";
import { findActiveTelegramByPartnerId, findActiveTelegramPelelang } from "../../db/repo/telegram";
import type { Executor } from "../../db/types";
import { telegramEnabled } from "../../infra/telegram/config";
import { PELELANG_ID, waMode } from "../../infra/whatsapp/mode";
import { listPelelangPhones } from "../wa/pelelang-phones";
import { normalizePhone } from "../../infra/whatsapp/phone";
import { formatTelegramText } from "../../shared/telegram-format";
import { formatWhatsAppText } from "../../shared/wa-format";
import type { TextSender } from "../../infra/whatsapp/transport";
import { currentTelegramReplyContext } from "./reply-context";

const NO_PHONE_ERROR = "Nomor tujuan belum terdaftar.";

export type NotificationChannel = "whatsapp" | "telegram";

export interface Notification {
  partnerId: string;
  text: string;
  dedupeKey: string;
  /** Nomor tujuan spesifik; kosong = alamat default partnerId. */
  targetPhone?: string | null;
  /** Kanal eksplisit; kosong = diputuskan aturan routing di bawah. */
  channel?: NotificationChannel;
  /** Chat Telegram tujuan spesifik untuk kanal telegram. */
  targetChatId?: string | null;
}

interface RoutedNotification {
  channel: NotificationChannel;
  targetPhone: string | null;
  targetChatId: string | null;
}

/**
 * Keputusan routing satu notifikasi keluar (satu pesan, satu kanal, tidak
 * pernah dobel ke WhatsApp dan Telegram sekaligus):
 * 1. Kanal eksplisit dari pemanggil menang.
 * 2. Balasan untuk aktor yang sedang menulis dari Telegram kembali ke
 *    Telegram (konteks balasan adapter), walau aktor itu juga punya WhatsApp.
 * 3. Notifikasi proaktif: aktor terdaftar Telegram dan tidak punya alamat
 *    WhatsApp aktif (mitra tanpa partners.phone, pelelang tanpa nomor
 *    WhatsApp aktif di database) diarahkan ke Telegram.
 * 4. Selain itu WhatsApp seperti sebelumnya.
 * Kanal Telegram mati (token kosong) berarti aturan 2-3 tidak pernah
 * memilih Telegram, jadi perilaku lama utuh.
 */
async function routeNotification(
  exec: Executor,
  notification: Notification,
): Promise<RoutedNotification> {
  const whatsapp: RoutedNotification = {
    channel: "whatsapp",
    targetPhone: notification.targetPhone ?? null,
    targetChatId: null,
  };
  if (notification.channel === "whatsapp") return whatsapp;
  if (notification.channel === "telegram") {
    return {
      channel: "telegram",
      targetPhone: null,
      targetChatId: notification.targetChatId ?? null,
    };
  }
  if (!telegramEnabled()) return whatsapp;

  const replyContext = currentTelegramReplyContext();
  if (replyContext && replyContext.partnerScopeId === notification.partnerId) {
    return { channel: "telegram", targetPhone: null, targetChatId: replyContext.chatId };
  }

  if (notification.partnerId === PELELANG_ID) {
    if ((await listPelelangPhones(exec)).length > 0) return whatsapp;
    const accounts = await findActiveTelegramPelelang(exec);
    // targetChatId kosong = broadcast ke semua chat pelelang saat flush,
    // sama seperti broadcast ke semua nomor LPI di database.
    return accounts.length > 0
      ? { channel: "telegram", targetPhone: null, targetChatId: null }
      : whatsapp;
  }
  // Balasan ke nomor spesifik (targetPhone) adalah alamat WhatsApp yang
  // dipilih pemanggil; jangan dialihkan ke Telegram.
  if (notification.targetPhone) return whatsapp;
  const phone = await findPartnerPhone(exec, notification.partnerId);
  if (phone && normalizePhone(phone)) return whatsapp;
  const accounts = await findActiveTelegramByPartnerId(exec, notification.partnerId);
  return accounts.length > 0
    ? { channel: "telegram", targetPhone: null, targetChatId: null }
    : whatsapp;
}

/**
 * Satu pintu notifikasi keluar. WhatsApp di mode simulated hanya dicatat
 * berstatus simulated; mode baileys masuk antrean pending. Baris Telegram
 * selalu pending karena hanya dibuat saat kanal Telegram hidup, dan
 * dikirim worker Telegram (flushTelegramOutbox).
 */
export async function enqueueNotification(
  exec: Executor,
  notification: Notification,
): Promise<void> {
  const routed = await routeNotification(exec, notification);
  await insertOutboxMessage(exec, {
    partnerId: notification.partnerId,
    targetPhone: routed.targetPhone,
    targetChatId: routed.targetChatId,
    channel: routed.channel,
    // Satu pintu keluar: markdown model/template dirapikan sesuai kanal di sini.
    text:
      routed.channel === "telegram"
        ? formatTelegramText(notification.text)
        : formatWhatsAppText(notification.text),
    dedupeKey: notification.dedupeKey,
    status: routed.channel === "telegram" || waMode() === "baileys" ? "pending" : "simulated",
  });
}

export interface FlushResult {
  sent: number;
  failed: number;
  pending: number;
}

/**
 * Daftar nomor tujuan untuk satu baris outbox WhatsApp:
 * - targetPhone terisi -> nomor itu saja (balasan ke pengirim pesan masuk),
 * - pelelang -> semua nomor LPI aktif di database (notifikasi broadcast),
 * - mitra -> partners.phone milik mitra tersebut.
 */
async function resolvePhones(partnerId: string, targetPhone: string | null): Promise<string[]> {
  if (targetPhone) {
    const normalized = normalizePhone(targetPhone);
    return normalized ? [normalized] : [];
  }
  if (partnerId === PELELANG_ID) return listPelelangPhones(getDb());
  const phone = await findPartnerPhone(getDb(), partnerId);
  if (!phone) return [];
  const normalized = normalizePhone(phone);
  return normalized ? [normalized] : [];
}

/**
 * Kirim isi outbox WhatsApp yang berstatus pending. Satu baris = satu pesan;
 * baris yang gagal dikembalikan ke antrean sampai OUTBOX_MAX_ATTEMPTS lalu
 * ditandai failed. Baris kanal telegram tidak disentuh di sini.
 */
export async function flushOutbox(
  sender: TextSender,
  opts: { limit?: number; now?: Date } = {},
): Promise<FlushResult> {
  const db = getDb();
  const now = opts.now ?? new Date();
  const claimed = await db.transaction(async (tx) =>
    claimPendingOutbox(tx, opts.limit ?? 10, "whatsapp"),
  );
  const result: FlushResult = { sent: 0, failed: 0, pending: 0 };

  for (const row of claimed) {
    const phones = await resolvePhones(row.partnerId, row.targetPhone ?? null);
    if (phones.length === 0) {
      await markOutboxFailed(db, row.id, NO_PHONE_ERROR);
      result.failed += 1;
      continue;
    }
    let sentAny = false;
    const failureMessages: string[] = [];
    for (const phone of phones) {
      try {
        await sender.sendText(phone, row.text);
        sentAny = true;
      } catch (error) {
        failureMessages.push(error instanceof Error ? error.message : String(error));
      }
    }
    if (sentAny) {
      await markOutboxSent(db, row.id, now);
      result.sent += 1;
      continue;
    }
    const message = failureMessages[0] ?? "Gagal mengirim pesan.";
    if (row.attempts >= OUTBOX_MAX_ATTEMPTS) {
      await markOutboxFailed(db, row.id, message);
      result.failed += 1;
    } else {
      await requeueOutbox(db, row.id, message);
      result.pending += 1;
    }
  }
  return result;
}
