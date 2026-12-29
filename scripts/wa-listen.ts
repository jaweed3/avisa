import { closeDb } from "../src/infra/db/client";
import { connectWhatsApp } from "../src/infra/whatsapp/baileys/socket";
import { waAuthDir } from "../src/infra/whatsapp/mode";
import { handleInboundMessage } from "../src/modules/offers/inbound";

/**
 * Dengar pesan WhatsApp masuk lalu proses lewat pipeline inbound, tanpa scheduler/outbox.
 * Contoh: bun scripts/wa-listen.ts 120 --no-llm
 */
const args = process.argv.slice(2);
const seconds = Number(args[0] ?? 120);
const noLlm = args.includes("--no-llm");

console.log(`Mendengarkan pesan WhatsApp masuk selama ${seconds} detik...`);
await connectWhatsApp({
  authDir: waAuthDir(),
  onMessage: async (message) => {
    const result = await handleInboundMessage(message, noLlm ? { llm: null } : {});
    console.log(`MASUK dari ${message.fromPhone}: "${message.text}"`);
    console.log(`HASIL ${JSON.stringify(result)}`);
  },
});

setTimeout(async () => {
  await closeDb();
  process.exit(0);
}, seconds * 1000);
