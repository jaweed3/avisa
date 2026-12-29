import { insertOutboxMessage } from "../db/repo/outbox";
import type { Executor } from "../db/types";

/**
 * NotifyPort simulasi jujur: pesan masuk outbox status "simulated",
 * TIDAK dikirim ke WhatsApp asli. Baileys asli fase berikutnya (PROJECT.md).
 *
 * Menerima Executor supaya baris outbox ditulis di transaksi yang sama dengan
 * perubahan state yang memicunya: keputusan tersimpan dan pesan tidak hilang.
 */
export async function enqueueSimulated(
  exec: Executor,
  partnerId: string,
  text: string,
  dedupeKey: string,
): Promise<void> {
  await insertOutboxMessage(exec, {
    partnerId,
    channel: "whatsapp",
    text,
    dedupeKey,
    status: "simulated",
  });
}
