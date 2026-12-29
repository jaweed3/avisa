import { closeDb } from "../src/infra/db/client";
import { handleInboundMessage } from "../src/modules/offers/inbound";

/**
 * Simulasi pesan mitra masuk tanpa WhatsApp (memakai pipeline inbound yang sama).
 * Contoh: bun scripts/wa-simulate-inbound.ts 6285143396221 "ya saya ambil #a3f9c1"
 */
const [phone, ...words] = process.argv.slice(2);
const text = words.join(" ");
if (!phone || !text) {
  console.error("Pakai: bun scripts/wa-simulate-inbound.ts <nomor> <teks balasan...>");
  process.exit(1);
}
const result = await handleInboundMessage({
  waMessageId: `sim-${crypto.randomUUID()}`,
  fromPhone: phone,
  text,
});
console.log(JSON.stringify(result, null, 2));
await closeDb();
