import { closeDb, getDb } from "../src/infra/db/client";
import { setPartnerPhone } from "../src/infra/db/repo/partners";
import { normalizePhone } from "../src/infra/whatsapp/phone";

/**
 * Bind nomor WhatsApp ke mitra, atau kosongkan dengan "-".
 * Contoh: bun scripts/wa-set-phone.ts partner-pasar-segar 6285143396221
 */
const [partnerId, rawPhone] = process.argv.slice(2);
if (!partnerId) {
  console.error("Pakai: bun scripts/wa-set-phone.ts <partnerId> <nomor|->");
  process.exit(1);
}
const phone = rawPhone === "-" ? null : normalizePhone(rawPhone ?? "");
await setPartnerPhone(getDb(), partnerId, phone);
console.log(phone ? `Nomor ${partnerId} diset ke ${phone}.` : `Nomor ${partnerId} dikosongkan.`);
await closeDb();
