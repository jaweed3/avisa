import { closeDb } from "../src/db/client";
import { connectWhatsApp } from "../src/infra/whatsapp/baileys/socket";
import { waAuthDir } from "../src/infra/whatsapp/mode";
import { handleWhatsAppMessage } from "../src/modules/wa/inbound";

/**
 * Dengar pesan WhatsApp masuk lalu proses lewat router WA (penawaran deterministik / agent), tanpa scheduler/outbox.
 * Contoh: bun scripts/wa-listen.ts 120
 */
const args = process.argv.slice(2);
const seconds = Number(args[0] ?? 120);

console.log(`Mendengarkan pesan WhatsApp masuk selama ${seconds} detik...`);
await connectWhatsApp({
  authDir: waAuthDir(),
  onMessage: async (message) => {
    const result = await handleWhatsAppMessage(message);
    console.log(`MASUK dari ${message.fromPhone}: "${message.text}"`);
    console.log(`HASIL ${JSON.stringify(result)}`);
  },
});

setTimeout(async () => {
  await closeDb();
  process.exit(0);
}, seconds * 1000);
