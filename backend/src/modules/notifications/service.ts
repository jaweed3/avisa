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
import type { Executor } from "../../db/types";
import { PELELANG_ID, pelelangPhones, waMode } from "../../infra/whatsapp/mode";
import { normalizePhone } from "../../infra/whatsapp/phone";
import { formatWhatsAppText } from "../../shared/wa-format";
import type { TextSender } from "../../infra/whatsapp/transport";

const NO_PHONE_ERROR = "Nomor tujuan belum terdaftar.";

export interface Notification {
  partnerId: string;
  text: string;
  dedupeKey: string;
  /** Nomor tujuan spesifik; kosong = alamat default partnerId. */
  targetPhone?: string | null;
}

/**
 * Satu pintu notifikasi keluar. Di mode simulated pesan hanya dicatat di outbox
 * berstatus simulated; di mode baileys pesan masuk antrean pending untuk dikirim.
 */
export async function enqueueNotification(
  exec: Executor,
  notification: Notification,
): Promise<void> {
  await insertOutboxMessage(exec, {
    partnerId: notification.partnerId,
    targetPhone: notification.targetPhone ?? null,
    channel: "whatsapp",
    // Satu pintu keluar: markdown model/template dirapikan jadi format WhatsApp di sini.
    text: formatWhatsAppText(notification.text),
    dedupeKey: notification.dedupeKey,
    status: waMode() === "baileys" ? "pending" : "simulated",
  });
}

export interface FlushResult {
  sent: number;
  failed: number;
  pending: number;
}

/**
 * Daftar nomor tujuan untuk satu baris outbox:
 * - targetPhone terisi -> nomor itu saja (balasan ke pengirim pesan masuk),
 * - pelelang -> semua nomor WA_PELELANG_PHONE (notifikasi broadcast),
 * - mitra -> partners.phone milik mitra tersebut.
 */
async function resolvePhones(partnerId: string, targetPhone: string | null): Promise<string[]> {
  if (targetPhone) {
    const normalized = normalizePhone(targetPhone);
    return normalized ? [normalized] : [];
  }
  if (partnerId === PELELANG_ID) return pelelangPhones();
  const phone = await findPartnerPhone(getDb(), partnerId);
  if (!phone) return [];
  const normalized = normalizePhone(phone);
  return normalized ? [normalized] : [];
}

/**
 * Kirim isi outbox yang berstatus pending. Satu baris = satu pesan; baris yang
 * gagal dikembalikan ke antrean sampai OUTBOX_MAX_ATTEMPTS lalu ditandai failed.
 */
export async function flushOutbox(
  sender: TextSender,
  opts: { limit?: number; now?: Date } = {},
): Promise<FlushResult> {
  const db = getDb();
  const now = opts.now ?? new Date();
  const claimed = await db.transaction(async (tx) => claimPendingOutbox(tx, opts.limit ?? 10));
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
