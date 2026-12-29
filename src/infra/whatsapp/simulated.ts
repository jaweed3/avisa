import { getDb } from "../db/client";
import { outbox } from "../db/schema";

/**
 * NotifyPort simulasi jujur: pesan masuk outbox status "simulated",
 * TIDAK dikirim ke WhatsApp asli. Baileys asli fase berikutnya (PROJECT.md).
 */
export async function enqueueSimulated(
  partnerId: string,
  text: string,
  dedupeKey: string,
): Promise<void> {
  await getDb()
    .insert(outbox)
    .values({ id: crypto.randomUUID(), partnerId, text, dedupeKey, status: "simulated" })
    .onDuplicateKeyUpdate({ set: { status: "simulated" } });
}
