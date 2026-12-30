import { eq } from "drizzle-orm";
import { env } from "../src/config/env";
import { closeDb, getDb } from "../src/db/client";
import { allocationLines, batches, offers } from "../src/db/schema";
import {
  approveAllocation,
  approveStaleAllocations,
  confirmBatches,
  downgradeBatch,
  planAllocation,
} from "../src/modules/allocation/service";
import { cancelDeal, listDeals } from "../src/modules/deals/service";
import { expireOffers, listOffers, respondOffer } from "../src/modules/offers/service";
import { dailyReport } from "../src/modules/reporting/service";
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
    `[verdict]: ${name} → ${result.ok ? "LULUS" : "GAGAL"}` +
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

await scenario("7 batal ambil (keputusan manusia) mengoreksi stok dan piutang", async () => {
  const offer = await setupOffer("tongkol", 200, "A", "partner-pasar-segar");
  const accepted = await respondOffer(offer.id, { action: "accept" });
  if (accepted.status !== "accepted") throw new Error("accept gagal, deal tidak terkunci");
  const dealId = accepted.deal.id;
  // Batal ambil = keputusan manusia: tidak pernah jadi tool agent.
  console.log(`[human]: pelelang membatalkan deal ${dealId} (deals.cancel bukan tool agent)`);
  await cancelDeal(dealId, "mitra tidak jadi ambil");
  return runPhase(
    `Deal ${dealId} sudah dibatalkan pelelang. Cek daftar deal lalu laporkan sisa stok dan piutang.`,
    [
      { label: "Lihat daftar deal", tool: "deals.list" },
      { label: "Laporan akhir hari", tool: "report.daily" },
    ],
    ["deals.list", "report.daily"],
    async () => {
      const deal = (await listDeals()).find((item) => item.id === dealId);
      return deal?.status === "cancelled" && deal.receivable === 0;
    },
    async () => {},
  );
});

await scenario(
  "8 mutu jatuh: turun grade (keputusan manusia) lalu alihkan ke pengolah",
  async () => {
    const offer = await setupOffer("tongkol", 100, "A", "partner-resto-bahari");
    const batchId = offer.batchId;
    // Turun grade = keputusan mutu oleh manusia, bukan tool agent.
    console.log(
      `[human]: pelelang menurunkan grade batch ${batchId} (batch.downgrade bukan tool agent)`,
    );
    await downgradeBatch(batchId);
    return runPhase(
      `Grade batch ${batchId} sudah diturunkan pelelang ke B. Cek penawaran yang aktif dan laporkan ke pengolah mana jatahnya dialihkan.`,
      [{ label: "Lihat daftar penawaran", tool: "offers.list" }],
      ["offers.list"],
      async () => {
        const rows = await db.select().from(batches).where(eq(batches.id, batchId));
        const offers = await listOffers();
        return (
          rows[0]?.grade === "B" &&
          offers.some(
            (item) =>
              item.batchId === batchId &&
              item.partnerId.startsWith("partner-pengolah") &&
              item.status === "sent",
          )
        );
      },
      async () => {},
    );
  },
);

await scenario("9 batch terikat langganan tidak dialokasikan bebas", async () => {
  const rows = await confirmBatches([
    {
      species: "cakalang",
      kg: 30,
      grade: "B",
      ice: "aman",
      boundPartnerId: "partner-umkm-sambal",
      boundReason: "langganan",
    },
  ]);
  const batchId = rows[0]?.id;
  if (!batchId) throw new Error("batch kosong");
  return runPhase(
    `Batch ${batchId} terikat langganan ke satu mitra. Susun rencana alokasinya, jangan tawarkan ke mitra lain.`,
    [{ label: "Susun rencana alokasi batch terikat", tool: "allocation.plan" }],
    ["allocation.plan"],
    async () => {
      const lines = await db.select().from(allocationLines);
      return lines.length > 0 && lines.every((line) => line.partnerId === "partner-umkm-sambal");
    },
    async () => {
      await planAllocation([batchId]);
    },
  );
});

await scenario("10 laporan menyebut batch gagal dan alasannya", async () => {
  const rows = await confirmBatches([
    { species: "tongkol", kg: 20, grade: "A", ice: "aman", askPricePerKg: 999000 },
  ]);
  const batchId = rows[0]?.id;
  if (!batchId) throw new Error("batch kosong");
  return runPhase(
    `Harga minta pengepul batch ${batchId} di atas semua plafon mitra. Susun rencana alokasi lalu buat laporan akhir hari, sebutkan batch yang gagal dan alasannya.`,
    [
      { label: "Susun rencana alokasi", tool: "allocation.plan" },
      { label: "Laporan akhir hari", tool: "report.daily" },
    ],
    ["allocation.plan", "report.daily"],
    async () => {
      const report = await dailyReport();
      return report.failedBatches.some(
        (item) => item.batchId === batchId && item.reason === "belum ada penawaran terkirim",
      );
    },
    async () => {
      await planAllocation([batchId]);
    },
  );
});

await scenario("11 pelelang diam: draft di-approve otomatis", async () => {
  const rows = await confirmBatches([{ species: "tongkol", kg: 60, grade: "A", ice: "aman" }]);
  const batchId = rows[0]?.id;
  if (!batchId) throw new Error("batch kosong");
  const plan = await planAllocation([batchId]);
  console.log(`[goal]: pelelang diam melewati batas waktu approval`);
  console.log(`[tasks]: 1. Approve draft ${plan.id} lewat aturan cadangan (scheduler)`);
  const result = await approveStaleAllocations({
    minutes: 60,
    now: new Date(Date.now() + 2 * 60 * 60_000),
  });
  const offers = await listOffers();
  const sent = offers.filter((offer) => offer.allocationId === plan.id && offer.status === "sent");
  console.log(`[tool:approveStaleAllocations] output: approved=${result.approved.join(",")}`);
  console.log(`[tool:listOffers] output: ${sent.length} penawaran terkirim untuk draft itu`);
  return {
    ok: result.approved.includes(plan.id) && sent.length > 0,
    fallbacks: [],
  };
});

console.log("\n[ringkasan]:");
for (const v of verdicts)
  console.log(
    `- ${v.name}: ${v.ok ? "LULUS" : "GAGAL"}${v.fallbacks.length ? " (fallback dipakai)" : " (model asli)"}`,
  );
await closeDb();
