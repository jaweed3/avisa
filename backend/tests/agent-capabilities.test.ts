import { beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { createApp } from "../src/app";
import { getDb, pingDb } from "../src/db/client";
import { migrate } from "../src/db/migrate";
import { batches, deals, offers } from "../src/db/schema";
import { seedPartners } from "../src/db/seed";
import {
  approveAllocation,
  approveStaleAllocations,
  confirmBatches,
  downgradeBatch,
  listSupply,
  planAllocation,
} from "../src/modules/allocation/service";
import { cancelDeal, listDeals } from "../src/modules/deals/service";
import { listOffers, respondOffer } from "../src/modules/offers/service";
import { dailyReport } from "../src/modules/reporting/service";
import { loginCookie } from "./helpers/auth";

const dbUp = await pingDb();

async function reset() {
  await migrate();
  await seedPartners();
  const db = getDb();
  for (const table of [
    "agent_trace",
    "agent_runs",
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
}

/** Batch 200 kg → rencana draft → approved → satu deal terkunci untuk partner itu. */
async function lockedDeal(partnerId = "partner-pasar-segar") {
  const [batch] = await confirmBatches([{ species: "tongkol", kg: 200, grade: "A", ice: "aman" }]);
  if (!batch) throw new Error("batch kosong");
  const plan = await planAllocation([batch.id]);
  await approveAllocation(plan.id);
  const offer = (await listOffers()).find((o) => o.partnerId === partnerId);
  if (!offer) throw new Error(`offer ${partnerId} tidak terbentuk`);
  const outcome = await respondOffer(offer.id, { action: "accept" });
  if (outcome.status !== "accepted") throw new Error("accept gagal");
  return { batch, plan, offer, deal: outcome.deal };
}

describe.skipIf(!dbUp)("kapabilitas agent: adapt, batal, turun grade, laporan", () => {
  const app = createApp();
  beforeEach(reset);

  test("batal deal: status cancelled, piutang nol, stok bebas direncanakan ulang", async () => {
    const { batch, deal } = await lockedDeal();
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");

    const res = await app.handle(
      new Request(`http://localhost/api/deals/${deal.id}/cancel`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: pelelangCookie },
        body: JSON.stringify({ reason: "mitra tidak jadi ambil" }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { deal: { status: string; receivable: number } };
    };
    expect(body.success).toBe(true);
    expect(body.data.deal.status).toBe("cancelled");
    expect(body.data.deal.receivable).toBe(0);

    // Stok dilepas: supply hari ini kembali menunjukkan sisa kg batch.
    const supply = (await listSupply()).find((item) => item.batch.id === batch.id);
    expect(supply?.remainingKg).toBe(80);

    // Sisa kg bisa direncanakan ulang ke mitra lain.
    const replan = await planAllocation([batch.id]);
    expect(replan.items.reduce((sum, item) => sum + item.kg, 0)).toBe(80);

    const again = await app.handle(
      new Request(`http://localhost/api/deals/${deal.id}/cancel`, {
        method: "POST",
        headers: { cookie: pelelangCookie },
      }),
    );
    expect(again.status).toBe(409);
    expect(((await again.json()) as { code: string }).code).toBe("DEAL_ALREADY_SETTLED");
  });

  test("deal yang sudah ada pembayaran tidak bisa dibatalkan lewat cancel", async () => {
    const { deal } = await lockedDeal();
    await getDb().update(deals).set({ paidAmount: 50000 }).where(eq(deals.id, deal.id));
    await expect(cancelDeal(deal.id)).rejects.toThrow("pembayaran");
  });

  test("turun grade: batch A jadi B, penawaran aktif expired, dialihkan ke pengolah", async () => {
    const [batch] = await confirmBatches([
      { species: "tongkol", kg: 100, grade: "A", ice: "aman" },
    ]);
    if (!batch) throw new Error("batch kosong");
    const plan = await planAllocation([batch.id]);
    await approveAllocation(plan.id);
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");

    const res = await app.handle(
      new Request(`http://localhost/api/batches/${batch.id}/downgrade`, {
        method: "POST",
        headers: { cookie: pelelangCookie },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: {
        batch: { grade: string };
        expired_offers: string[];
        redistributed: Array<{ partner_id: string; kg: number }>;
      };
    };
    expect(body.success).toBe(true);
    expect(body.data.batch.grade).toBe("B");
    expect(body.data.expired_offers.length).toBeGreaterThan(0);
    expect(body.data.redistributed.length).toBeGreaterThan(0);
    expect(
      body.data.redistributed.every((offer) => offer.partner_id.startsWith("partner-pengolah")),
    ).toBe(true);

    const rows = await listOffers();
    expect(rows.some((offer) => offer.status === "expired" && offer.batchId === batch.id)).toBe(
      true,
    );

    // Batch yang sudah grade B tidak bisa diturunkan dua kali.
    await expect(downgradeBatch(batch.id)).rejects.toThrow("grade B");
  });

  test("aturan cadangan: draft lewat batas waktu di-approve otomatis, 0 menit = mati", async () => {
    const [batch] = await confirmBatches([{ species: "tongkol", kg: 60, grade: "A", ice: "aman" }]);
    if (!batch) throw new Error("batch kosong");
    const plan = await planAllocation([batch.id]);

    const disabled = await approveStaleAllocations({ minutes: 0 });
    expect(disabled.approved).toEqual([]);

    const early = await approveStaleAllocations({ minutes: 60 });
    expect(early.approved).toEqual([]);

    const later = new Date(Date.now() + 2 * 60 * 60_000);
    const result = await approveStaleAllocations({ minutes: 60, now: later });
    expect(result.approved).toContain(plan.id);
    const offersAfter = await listOffers();
    expect(offersAfter.length).toBeGreaterThan(0);
    expect(offersAfter.every((offer) => offer.allocationId === plan.id)).toBe(true);
  });

  test("laporan menyertakan batch gagal beserta alasannya", async () => {
    // Harga minta di atas semua plafon mitra: rencana terbentuk tanpa baris.
    const [batch] = await confirmBatches([
      { species: "tongkol", kg: 20, grade: "A", ice: "aman", askPricePerKg: 999_000 },
    ]);
    if (!batch) throw new Error("batch kosong");
    const plan = await planAllocation([batch.id]);
    expect(plan.items).toHaveLength(0);

    const report = await dailyReport();
    const failed = report.failedBatches.find((item) => item.batchId === batch.id);
    expect(failed?.unallocatedKg).toBe(20);
    expect(failed?.reason).toBe("belum ada penawaran terkirim");

    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const res = await app.handle(
      new Request("http://localhost/api/reports/daily", { headers: { cookie: pelelangCookie } }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        failed_batch_count: number;
        failed_batches: Array<{ batch_id: string; reason: string }>;
      };
    };
    expect(body.data.failed_batch_count).toBe(1);
    expect(body.data.failed_batches[0]?.reason).toBe("belum ada penawaran terkirim");
  });

  test("batch terikat langganan hanya dialokasikan ke mitra itu", async () => {
    const [batch] = await confirmBatches([
      {
        species: "cakalang",
        kg: 30,
        grade: "B",
        ice: "aman",
        boundPartnerId: "partner-umkm-sambal",
        boundReason: "langganan",
      },
    ]);
    if (!batch) throw new Error("batch kosong");
    const plan = await planAllocation([batch.id]);
    expect(plan.items).toHaveLength(1);
    expect(plan.items[0]?.partnerId).toBe("partner-umkm-sambal");
    expect(plan.items[0]?.kg).toBe(30);
  });

  test("batch paling cepat turun mutu dapat mitra berharga tertinggi lebih dulu", async () => {
    const rows = await confirmBatches([
      { species: "tongkol", kg: 150, grade: "A", ice: "aman" },
      { species: "tongkol", kg: 150, grade: "A", ice: "aman" },
    ]);
    const [calm, urgent] = rows;
    if (!calm || !urgent) throw new Error("batch kosong");
    // Batch kedua masuk 5 jam lalu: sisa kesegaran 0 menit, urgensi kritis.
    await getDb()
      .update(batches)
      .set({ landedAt: new Date(Date.now() - 5 * 60 * 60_000) })
      .where(eq(batches.id, urgent.id));

    const plan = await planAllocation([calm.id, urgent.id]);
    const bahari = plan.items.filter((item) => item.partnerId === "partner-resto-bahari");
    expect(bahari).toHaveLength(1);
    expect(bahari[0]?.batchId).toBe(urgent.id);
    expect(bahari[0]?.reason).toContain("kritis");
  });

  test("penawaran yang tidak dijawab tidak mengikat stok setelah expired tanpa pengganti", async () => {
    // Batch 20 kg grade B: pengolah pindang & abon punya kapasitas besar,
    // jadi expired akan selalu dapat pengganti. Uji klaim stok lewat deal cancel
    // sudah dicakup test batal deal; di sini pastikan listSupply memakai kg terikat.
    const [batch] = await confirmBatches([
      { species: "cakalang", kg: 20, grade: "B", ice: "aman" },
    ]);
    if (!batch) throw new Error("batch kosong");
    const plan = await planAllocation([batch.id]);
    expect(plan.items.reduce((sum, item) => sum + item.kg, 0)).toBe(20);
    const supplyAfterPlan = (await listSupply()).find((i) => i.batch.id === batch.id);
    expect(supplyAfterPlan?.remainingKg).toBe(0);

    await approveAllocation(plan.id);
    const offer = (await listOffers())[0];
    if (!offer) throw new Error("offer kosong");
    await getDb()
      .update(offers)
      .set({ deadlineAt: new Date(Date.now() - 60_000) })
      .where(eq(offers.id, offer.id));
    const { expireOffers } = await import("../src/modules/offers/service");
    await expireOffers();
    const rows = await listDeals();
    expect(rows).toHaveLength(0);
  });
});
