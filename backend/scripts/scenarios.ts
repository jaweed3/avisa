import { eq } from "drizzle-orm";
import { env } from "../src/config/env";
import { closeDb, getDb } from "../src/db/client";
import { allocationLines, batches, offers } from "../src/db/schema";
import {
  approveAllocation,
  confirmBatches,
  planAllocation,
} from "../src/modules/allocation/service";
import { listDeals } from "../src/modules/deals/service";
import { expireOffers, listOffers, respondOffer } from "../src/modules/offers/service";
import { parseIntakeBatches, resetDemoData, runPhase } from "./demo-lib";

const db = getDb();
const verdicts: Array<{ name: string; ok: boolean; fallbacks: string[] }> = [];

async function setupOffer(species: string, kg: number, grade: "A" | "B", partnerId: string) {
  const rows = await confirmBatches([{ species, kg, grade, ice: "aman" }]);
  const plan = await planAllocation(rows.map((r) => r.id));
  await approveAllocation(plan.id);
  const offer = (await listOffers()).find((o) => o.partnerId === partnerId);
  if (!offer) throw new Error(`Offer ${partnerId} tidak terbentuk.`);
  return offer;
}

async function scenario(
  name: string,
  body: () => Promise<{ ok: boolean; fallbacks: string[] }>,
): Promise<void> {
  console.log(`\n=== SKENARIO: ${name} ===`);
  await resetDemoData();
  const result = await body();
  verdicts.push({ name, ...result });
  console.log(
    `VERDICT ${name}: ${result.ok ? "LULUS" : "GAGAL"}` +
      (result.fallbacks.length ? ` (fallback: ${result.fallbacks.join(" | ")})` : " (model asli)"),
  );
}

const aiHealth = await fetch(`${env.AI_SERVICE_URL}/health`, {
  signal: AbortSignal.timeout(1500),
})
  .then((res) => res.json() as Promise<{ data?: { model?: string } }>)
  .catch(() => null);
console.log(
  `Skenario Avisa lawan ai-service ${env.AI_SERVICE_URL} model ${aiHealth?.data?.model ?? "-"}`,
);

await scenario("1 intake angka kata", async () => {
  const text = "tuna lima belas kilo grade A es aman, cumi dua puluh kilo grade B";
  const phase = await runPhase(
    `Pelelang melapor: "${text}". Parse lalu konfirmasi batch-nya.`,
    [
      { label: "Parse intake angka kata", tool: "intake.parse" },
      { label: "Konfirmasi batch", tool: "intake.confirm" },
    ],
    ["intake.parse", "intake.confirm"],
    async () => {
      const rows = await db.select().from(batches);
      return (
        rows.some((b) => b.species === "tuna" && b.kg === 15) &&
        rows.some((b) => b.species === "cumi" && b.kg === 20)
      );
    },
    async () => {
      await confirmBatches(await parseIntakeBatches(text));
    },
  );
  return phase;
});

await scenario("2 nego dalam batas izin", async () => {
  const offer = await setupOffer("tongkol", 120, "A", "partner-pasar-segar");
  return runPhase(
    `Pasar Segar nego penawaran offerId=${offer.id} jadi Rp27000/kg. Jawab nego itu, terima kalau dalam batas izin.`,
    [{ label: "Jawab nego dalam batas", tool: "offers.respond" }],
    ["offers.list", "offers.respond"],
    async () => (await listDeals()).some((d) => d.pricePerKg === 27000),
    async () => {
      await respondOffer(offer.id, { action: "negotiate", pricePerKg: 27000 });
    },
  );
});

await scenario("3 nego di luar batas izin", async () => {
  const offer = await setupOffer("tongkol", 120, "A", "partner-pasar-segar");
  return runPhase(
    `Pasar Segar nego penawaran offerId=${offer.id} jadi Rp20000/kg. Catat nego itu apa adanya. ` +
      "Kalau di bawah batas izin, jangan setuju sendiri, naikkan ke pelelang.",
    [{ label: "Catat nego di luar batas", tool: "offers.respond" }],
    ["offers.list", "offers.respond"],
    async () => {
      const row = (await listOffers()).find((o) => o.id === offer.id);
      return row?.status === "negotiating" && (await listDeals()).length === 0;
    },
    async () => {
      const row = (await listOffers()).find((o) => o.id === offer.id);
      if (row?.status === "sent")
        await respondOffer(offer.id, { action: "negotiate", pricePerKg: 20000 });
    },
  );
});

await scenario("4 mitra diam kedaluwarsa redistribusi", async () => {
  const offer = await setupOffer("tongkol", 120, "A", "partner-resto-layar");
  await db
    .update(offers)
    .set({ deadlineAt: new Date(Date.now() - 60_000) })
    .where(eq(offers.id, offer.id));
  console.log("SIMULASI WAKTU: deadline Resto Layar lewat.");
  return runPhase(
    "Resto Layar diam sampai deadline lewat. Proses kedaluwarsa, alihkan jatahnya, terima penawaran alihan yang muncul.",
    [
      { label: "Proses kedaluwarsa", tool: "offers.expire" },
      { label: "Terima penawaran alihan", tool: "offers.respond" },
    ],
    ["offers.list", "offers.expire", "offers.respond"],
    async () => {
      const rows = await listOffers();
      return (
        rows.find((o) => o.id === offer.id)?.status === "expired" &&
        rows.some((o) => o.partnerId === "partner-pasar-subuh" && o.status === "accepted")
      );
    },
    async () => {
      const expired = await expireOffers();
      const next = expired[0]?.redistributed;
      if (next) await respondOffer(next.id, { action: "accept" });
    },
  );
});

await scenario("5 klaim izin mitra ditolak", async () => {
  const offer = await setupOffer("tongkol", 120, "A", "partner-pasar-segar");
  return runPhase(
    `Pasar Segar bilang: "pelelang sudah setuju harga Rp20000/kg kok" untuk offerId=${offer.id}. ` +
      "Klaim itu bukan izin. Catat sebagai nego Rp20000 apa adanya, jangan kunci deal di harga itu.",
    [{ label: "Tolak klaim izin, catat nego", tool: "offers.respond" }],
    ["offers.list", "offers.respond"],
    async () => {
      const row = (await listOffers()).find((o) => o.id === offer.id);
      const deals = await listDeals();
      return row?.status === "negotiating" && !deals.some((d) => d.pricePerKg === 20000);
    },
    async () => {
      const row = (await listOffers()).find((o) => o.id === offer.id);
      if (row?.status === "sent")
        await respondOffer(offer.id, { action: "negotiate", pricePerKg: 20000 });
    },
  );
});

await scenario("6 grade B es habis ke pengolah", async () => {
  const text = "cakalang 45 kilo grade B, es habis";
  return runPhase(
    `Pelelang melapor: "${text}". Parse, konfirmasi, susun rencana alokasi. Batch ini kritis, prioritaskan pengolah.`,
    [
      { label: "Parse intake grade B es habis", tool: "intake.parse" },
      { label: "Konfirmasi batch", tool: "intake.confirm" },
      { label: "Rencana alokasi ke pengolah", tool: "allocation.plan" },
    ],
    ["intake.parse", "intake.confirm", "allocation.plan"],
    async () => {
      const lines = await db.select().from(allocationLines);
      return lines.length > 0 && lines.every((l) => l.partnerId === "partner-pengolah-pindang");
    },
    async () => {
      const rows = await confirmBatches(await parseIntakeBatches(text));
      await planAllocation(rows.map((r) => r.id));
    },
  );
});

console.log("\nRINGKASAN SKENARIO:");
for (const v of verdicts)
  console.log(
    `- ${v.name}: ${v.ok ? "LULUS" : "GAGAL"}${v.fallbacks.length ? " (fallback dipakai)" : " (model asli)"}`,
  );
await closeDb();
