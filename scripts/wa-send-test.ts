import { closeDb, getDb } from "../src/infra/db/client";
import { findOutboxByDedupeKey } from "../src/infra/db/repo/outbox";
import { findPartnerPhone } from "../src/infra/db/repo/partners";
import { createBaileysSender } from "../src/infra/whatsapp/baileys/sender";
import { enqueueNotification, flushOutbox } from "../src/modules/notifications/service";
import { connectWhatsApp } from "../src/infra/whatsapp/baileys/socket";
import { waAuthDir } from "../src/infra/whatsapp/mode";

/**
 * Tes kirim nyata lewat pipeline outbox: enqueue (pending) -> flushOutbox -> Baileys.
 * Contoh: bun scripts/wa-send-test.ts partner-pasar-segar "Avisa: tes kirim."
 */
const partnerId = process.argv[2] ?? "partner-pasar-segar";
const text = process.argv.slice(3).join(" ") || "Avisa: tes kirim lewat Baileys.";
if (!process.env.WA_MODE) process.env.WA_MODE = "baileys";

const phone = await findPartnerPhone(getDb(), partnerId);
if (!phone) {
  console.error(`Mitra ${partnerId} belum punya nomor. Jalankan wa-set-phone dulu.`);
  await closeDb();
  process.exit(1);
}

let finished = false;
const timeout = setTimeout(() => {
  console.error("Timeout menunggu koneksi WhatsApp.");
  process.exit(1);
}, 60_000);

await connectWhatsApp({
  authDir: waAuthDir(),
  onOpen: async (socket) => {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    const dedupeKey = `test:kirim:${Date.now()}`;
    await enqueueNotification(getDb(), { partnerId, text, dedupeKey });
    const result = await flushOutbox(createBaileysSender(socket, { delayMs: 0 }));
    const row = await findOutboxByDedupeKey(getDb(), dedupeKey);
    console.log(
      `FLUSH ${JSON.stringify(result)} | status=${row?.status} attempts=${row?.attempts} error=${row?.error ?? "-"}`,
    );
    await socket.end(undefined);
    await closeDb();
    process.exit(row?.status === "sent" ? 0 : 1);
  },
});
