import { getDb } from "../../db/client";
import {
  claimPendingOutbox,
  markOutboxFailed,
  markOutboxSent,
  OUTBOX_MAX_ATTEMPTS,
  requeueOutbox,
} from "../../db/repo/outbox";
import { findActiveTelegramByPartnerId, findActiveTelegramPelelang } from "../../db/repo/telegram";
import type { TelegramBotApi } from "../../infra/telegram/api";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import { splitTelegramText } from "../../shared/telegram-format";
import type { FlushResult } from "../notifications/service";

const NO_CHAT_ERROR = "Chat Telegram tujuan belum terdaftar.";

/**
 * Chat tujuan satu baris outbox telegram:
 * - targetChatId terisi -> chat itu saja (balasan ke pengirim),
 * - pelelang -> semua chat pelelang terdaftar (broadcast, seperti nomor WA),
 * - mitra -> semua chat Telegram aktif milik mitra tersebut.
 */
async function resolveChatIds(partnerId: string, targetChatId: string | null): Promise<string[]> {
  if (targetChatId) return [targetChatId];
  const db = getDb();
  const accounts =
    partnerId === PELELANG_ID
      ? await findActiveTelegramPelelang(db)
      : await findActiveTelegramByPartnerId(db, partnerId);
  const chatIds = accounts
    .map((account) => account.telegramChatId)
    .filter((chatId): chatId is string => Boolean(chatId));
  return [...new Set(chatIds)];
}

/**
 * Kirim outbox kanal telegram yang pending lewat Bot API sendMessage.
 * Status jujur seperti flush WhatsApp: sent hanya bila minimal satu chat
 * menerima, gagal dikembalikan ke antrean sampai OUTBOX_MAX_ATTEMPTS
 * lalu failed dengan alasannya. Dedupe tetap di dedupe_key outbox.
 */
export async function flushTelegramOutbox(
  api: Pick<TelegramBotApi, "sendMessage">,
  opts: { limit?: number; now?: Date } = {},
): Promise<FlushResult> {
  const db = getDb();
  const now = opts.now ?? new Date();
  const claimed = await db.transaction(async (tx) =>
    claimPendingOutbox(tx, opts.limit ?? 10, "telegram"),
  );
  const result: FlushResult = { sent: 0, failed: 0, pending: 0 };

  for (const row of claimed) {
    const chatIds = await resolveChatIds(row.partnerId, row.targetChatId ?? null);
    if (chatIds.length === 0) {
      await markOutboxFailed(db, row.id, NO_CHAT_ERROR);
      result.failed += 1;
      continue;
    }
    let sentAny = false;
    const failureMessages: string[] = [];
    for (const chatId of chatIds) {
      try {
        for (const chunk of splitTelegramText(row.text)) {
          await api.sendMessage(chatId, chunk);
        }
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
    const message = failureMessages[0] ?? "Gagal mengirim pesan Telegram.";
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
