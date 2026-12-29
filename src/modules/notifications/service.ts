import { getDb } from "../../infra/db/client";
import {
  claimPendingOutbox,
  insertOutboxMessage,
  markOutboxFailed,
  markOutboxSent,
  OUTBOX_MAX_ATTEMPTS,
  requeueOutbox,
} from "../../infra/db/repo/outbox";
import { findPartnerPhone } from "../../infra/db/repo/partners";
import type { Executor } from "../../infra/db/types";
import { PELELANG_ID, pelelangPhone, waMode } from "../../infra/whatsapp/mode";
import { normalizePhone } from "../../infra/whatsapp/phone";
import type { TextSender } from "../../infra/whatsapp/transport";

const NO_PHONE_ERROR = "Nomor tujuan belum terdaftar.";

export interface Notification {
  partnerId: string;
  text: string;
  dedupeKey: string;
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
    channel: "whatsapp",
    text: notification.text,
    dedupeKey: notification.dedupeKey,
    status: waMode() === "baileys" ? "pending" : "simulated",
  });
}

export interface FlushResult {
  sent: number;
  failed: number;
  pending: number;
}

async function resolvePhone(partnerId: string): Promise<string | null> {
  if (partnerId === PELELANG_ID) return pelelangPhone();
  return findPartnerPhone(getDb(), partnerId);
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
    const phone = await resolvePhone(row.partnerId);
    if (!phone) {
      await markOutboxFailed(db, row.id, NO_PHONE_ERROR);
      result.failed += 1;
      continue;
    }
    try {
      await sender.sendText(normalizePhone(phone), row.text);
      await markOutboxSent(db, row.id, now);
      result.sent += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (row.attempts >= OUTBOX_MAX_ATTEMPTS) {
        await markOutboxFailed(db, row.id, message);
        result.failed += 1;
      } else {
        await requeueOutbox(db, row.id, message);
        result.pending += 1;
      }
    }
  }
  return result;
}
