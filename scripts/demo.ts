import { eq } from "drizzle-orm";
import { runAgent } from "../src/agent/loop";
import { tools } from "../src/agent/tools";
import { closeDb, getDb } from "../src/infra/db/client";
import { migrate } from "../src/infra/db/migrate";
import {
  approveAllocation,
  confirmBatches,
  dailyReport,
  expireOffers,
  listOffers,
  listTrace,
  planAllocation,
  respondOffer,
} from "../src/infra/db/repo";
import { seedPartners } from "../src/infra/db/seed";
import { offers } from "../src/infra/db/schema";
import { FakeLlmClient, hasLlmKey, OpenAiCompatibleClient } from "../src/infra/llm/client";
import { parseIntake } from "../src/modules/intake/service";

await migrate();
await seedPartners();
const db = getDb();
// Bersihkan data demo lama, mitra seed dipertahankan.
for (const table of [
  "agent_trace",
  "outbox",
  "events",
  "deals",
  "offers",
  "allocation_lines",
  "allocations",
  "batches",
]) {
  await db.execute(`DELETE FROM ${table}` as never);
}

const text = "tongkol 120 kilo grade A, cakalang 45 kilo grade B agak memar, es menipis";
const parsed = await parseIntake(text);
console.log("1. Intake:", JSON.stringify(parsed));
const batches = await confirmBatches(parsed.batches);
console.log("2. Batch terkonfirmasi:", batches.map((b) => `${b.species} ${b.kg}kg`).join(", "));

const plan = await planAllocation(batches.map((b) => b.id));
console.log("3. Rencana draft:", plan.items.map((i) => `${i.partnerName} ${i.kg}kg`).join(", "));

const approved = await approveAllocation(plan.id);
console.log("4. Approved, penawaran terkirim:", approved.offers.length);

const sent = await listOffers();
const byPartner = (id: string) => sent.find((o) => o.partnerId === id);
const pasar = byPartner("partner-pasar-segar");
const layar = byPartner("partner-resto-layar");
const bahari = byPartner("partner-resto-bahari");
const pengolah = byPartner("partner-pengolah-pindang");
if (!pasar || !layar || !bahari || !pengolah) throw new Error("Offer demo tidak lengkap.");

const nego = await respondOffer(pasar.id, { action: "negotiate", pricePerKg: 27000 });
console.log("5. Nego Pasar Segar Rp27000:", nego.next);

await db
  .update(offers)
  .set({ deadlineAt: new Date(Date.now() - 60_000) })
  .where(eq(offers.id, layar.id));
const expired = await expireOffers();
console.log(
  "6. Resto Layar diam, kedaluwarsa:",
  JSON.stringify(expired.map((e) => e.redistributed?.partnerName)),
);

await respondOffer(bahari.id, { action: "accept" });
await respondOffer(pengolah.id, { action: "accept" });
const redistributed = expired[0]?.redistributed;
if (redistributed) await respondOffer(redistributed.id, { action: "accept" });
console.log("7. Semua offer utama diterima, grade B masuk pengolah.");

// Agent loop: LLM asli kalau key ada, fake deterministik kalau tidak.
const llm = hasLlmKey()
  ? new OpenAiCompatibleClient()
  : new FakeLlmClient((_messages, step) =>
      step === 0
        ? { text: "", toolCalls: [{ id: "1", name: "report.daily", arguments: {} }] }
        : { text: "Laporan selesai.", toolCalls: [] },
    );
const agentResult = await runAgent("Buat laporan akhir hari.", tools, llm, {
  actorId: "pelelang-demo",
  role: "pelelang",
  runId: crypto.randomUUID(),
});
console.log("8. Agent:", agentResult.text);

console.log("9. Laporan:", JSON.stringify(await dailyReport()));
console.log("10. Trace:", (await listTrace()).map((t) => t.tool).join(", "));
await closeDb();
