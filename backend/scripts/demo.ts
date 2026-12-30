import { eq } from "drizzle-orm";
import { env } from "../src/config/env";
import { closeDb, getDb } from "../src/db/client";
import { allocations, batches, offers } from "../src/db/schema";
import { getAgentLog } from "../src/modules/agent-log/service";
import {
  approveAllocation,
  confirmBatches,
  planAllocation,
} from "../src/modules/allocation/service";
import { expireOffers, listOffers, respondOffer } from "../src/modules/offers/service";
import { dailyReport } from "../src/modules/reporting/service";
import { parseIntakeBatches, resetDemoData, runPhase } from "./demo-lib";

await resetDemoData();
const db = getDb();
const aiHealth = await fetch(`${env.AI_SERVICE_URL}/health`, {
  signal: AbortSignal.timeout(1500),
})
  .then((res) => res.json() as Promise<{ data?: { model?: string; llm_available?: boolean } }>)
  .catch(() => null);
console.log(
  `Demo Avisa end to end, ai-service ${env.AI_SERVICE_URL} model ${aiHealth?.data?.model ?? "-"} ` +
    `(llm_available=${String(aiHealth?.data?.llm_available ?? false)})`,
);

const text = "tongkol 120 kilo grade A, cakalang 45 kilo grade B agak memar, es menipis";
let allocationId = "";

const phase1 = await runPhase(
  `Pelelang melapor: "${text}". Parse laporan itu, bacakan ulang, pelelang menyetujui baca ulang itu, konfirmasi batch-nya, lalu susun rencana alokasi draft. Berhenti sebelum approval, pelelang yang approve.`,
  [
    { label: "Parse intake pelelang", tool: "intake.parse" },
    { label: "Konfirmasi batch", tool: "intake.confirm" },
    { label: "Susun rencana alokasi draft", tool: "allocation.plan" },
  ],
  ["intake.parse", "intake.confirm", "allocation.plan"],
  async () => {
    const [batchRows, allocRows] = await Promise.all([
      db.select().from(batches),
      db.select().from(allocations),
    ]);
    if (allocRows[0]) allocationId = allocRows[0].id;
    return batchRows.length >= 2 && allocRows.length >= 1;
  },
  async () => {
    const existing = await db.select().from(batches);
    const rows =
      existing.length >= 2 ? existing : await confirmBatches(await parseIntakeBatches(text));
    const plan = await planAllocation(rows.map((r) => r.id));
    allocationId = plan.id;
  },
);
console.log(
  `Fase 1 ${phase1.ok ? "OK" : "GAGAL"}, tool model: ${phase1.toolsUsed.join(", ") || "-"}`,
);

const approved = await approveAllocation(allocationId);
console.log(
  `\nAPPROVAL GATE: pelelang approve, ${approved.offers.length} penawaran terkirim (outbox simulasi).`,
);

const offerOf = async (partnerId: string) =>
  (await listOffers()).find((o) => o.partnerId === partnerId && o.status === "sent");

const phase2 = await runPhase(
  "Respons mitra masuk. Pasar Segar nego Rp27000/kg, terima kalau dalam batas izin. " +
    "Resto Bahari accept harga penawaran. Pengolah Pindang accept harga penawaran. " +
    "Resto Layar belum merespons, jangan disentuh. Pakai offers.list dulu untuk melihat offerId.",
  [
    { label: "Lihat daftar penawaran", tool: "offers.list" },
    { label: "Jawab nego Pasar Segar", tool: "offers.respond" },
    { label: "Terima Resto Bahari", tool: "offers.respond" },
    { label: "Terima Pengolah Pindang", tool: "offers.respond" },
  ],
  ["offers.list", "offers.respond"],
  async () => {
    const rows = await listOffers();
    const done = (id: string) => rows.find((o) => o.partnerId === id)?.status === "accepted";
    return (
      done("partner-pasar-segar") &&
      done("partner-resto-bahari") &&
      done("partner-pengolah-pindang")
    );
  },
  async () => {
    const pasar = await offerOf("partner-pasar-segar");
    if (pasar) await respondOffer(pasar.id, { action: "negotiate", pricePerKg: 27000 });
    for (const id of ["partner-resto-bahari", "partner-pengolah-pindang"]) {
      const offer = await offerOf(id);
      if (offer) await respondOffer(offer.id, { action: "accept" });
    }
  },
);
console.log(
  `Fase 2 ${phase2.ok ? "OK" : "GAGAL"}, tool model: ${phase2.toolsUsed.join(", ") || "-"}`,
);

const layar = await offerOf("partner-resto-layar");
if (layar) {
  await db
    .update(offers)
    .set({ deadlineAt: new Date(Date.now() - 60_000) })
    .where(eq(offers.id, layar.id));
  console.log("\nSIMULASI WAKTU: deadline Resto Layar lewat, mitra diam.");
}

const phase3 = await runPhase(
  "Resto Layar diam sampai deadline lewat. Proses penawaran kedaluwarsa supaya jatahnya " +
    "dialihkan, terima penawaran alihan yang muncul, lalu buat laporan akhir hari.",
  [
    { label: "Lihat daftar penawaran", tool: "offers.list" },
    { label: "Proses kedaluwarsa dan redistribusi", tool: "offers.expire" },
    { label: "Terima penawaran alihan", tool: "offers.respond" },
    { label: "Laporan akhir hari", tool: "report.daily" },
  ],
  ["offers.list", "offers.expire", "offers.respond", "report.daily"],
  async () => {
    const report = await dailyReport();
    return report.dealtKg >= 165 && report.expiredOffers >= 1;
  },
  async () => {
    const expired = await expireOffers();
    const next = expired[0]?.redistributed;
    if (next) await respondOffer(next.id, { action: "accept" });
    const subuh = await offerOf("partner-pasar-subuh");
    if (subuh) await respondOffer(subuh.id, { action: "accept" });
  },
);
console.log(
  `Fase 3 ${phase3.ok ? "OK" : "GAGAL"}, tool model: ${phase3.toolsUsed.join(", ") || "-"}`,
);

const report = await dailyReport();
console.log("\nLAPORAN AKHIR:", JSON.stringify(report));
const log = await getAgentLog();
console.log(
  `LOG AGENT terakhir: goal="${log.run?.goal.slice(0, 80)}…" status=${log.run?.status} ` +
    `trace=${log.trace.map((t) => t.tool).join(", ")}`,
);
const fallbacks = [...phase1.fallbacks, ...phase2.fallbacks, ...phase3.fallbacks];
console.log(
  fallbacks.length
    ? `FALLBACK TERPAKAI: ${fallbacks.join(" | ")}`
    : "FALLBACK: tidak ada, semua fase dikemudikan model asli.",
);
console.log(
  report.dealtKg >= 165 && phase1.ok && phase2.ok && phase3.ok
    ? "DEMO END TO END: SUKSES, semua batch teralokasi."
    : "DEMO END TO END: BELUM TUNTAS, lihat log di atas.",
);
await closeDb();
