import { beforeEach, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createApp } from "../src/app";
import { getDb, pingDb } from "../src/db/client";
import { events } from "../src/db/schema";
import {
  approveAllocation,
  confirmBatches,
  planAllocation,
} from "../src/modules/allocation/service";
import { settleDeal } from "../src/modules/deals/service";
import { listOffers, respondOffer } from "../src/modules/offers/service";
import { closeDay, dailyReport, getDayReport } from "../src/modules/reporting/service";
import { ConflictError } from "../src/shared/errors";
import { loginCookie } from "./helpers/auth";
import { resetTestDb } from "./helpers/db";

const dbUp = await pingDb();
const HOUR_MS = 60 * 60_000;

async function reset() {
  await resetTestDb();
}

describe.skipIf(!dbUp)("laporan hari operasional dan tutup hari", () => {
  beforeEach(reset);

  test("laporan hanya menghitung batch hari operasional Asia/Jakarta", async () => {
    const [today] = await confirmBatches([
      { species: "tongkol", kg: 100, grade: "A", ice: "aman" },
    ]);
    const [older] = await confirmBatches([
      { species: "cakalang", kg: 50, grade: "B", ice: "aman" },
    ]);
    if (!today || !older) throw new Error("batch kosong");
    await getDb().execute(
      sql`UPDATE batches SET landed_at = ${new Date(Date.now() - 26 * HOUR_MS)} WHERE id = ${older.id}`,
    );

    const report = await dailyReport();
    expect(report.batches).toBe(1);
    expect(report.totalKg).toBe(100);
    expect(report.failedBatches.map((b) => b.batchId)).toEqual([today.id]);
    expect(report.failedBatches[0]?.reason).toBe("belum ada penawaran terkirim");
  });

  test("offer sah tidak dihitung tanpa approval walau alokasi sudah done, offer draft dihitung", async () => {
    const [batch] = await confirmBatches([{ species: "tongkol", kg: 50, grade: "A", ice: "aman" }]);
    if (!batch) throw new Error("batch kosong");
    const plan = await planAllocation([batch.id]);
    await approveAllocation(plan.id);
    const [offer] = await listOffers();
    if (!offer) throw new Error("penawaran kosong");
    const outcome = await respondOffer(offer.id, { action: "accept" });
    if (outcome.status !== "accepted") throw new Error("deal tidak terbentuk");
    // Koreksi timbang: sisa batch alasan harus menyebut deal, bukan belum ada penawaran.
    await settleDeal(outcome.deal.id, 47, 500_000);
    await getDb().execute(sql`UPDATE allocations SET status = 'done' WHERE id = ${plan.id}`);

    const sah = await dailyReport();
    expect(sah.unapprovedOffersSent).toBe(0);
    expect(sah.failedBatches[0]?.reason).toBe(
      "sisa sesudah deal terkunci, belum dialokasikan lagi",
    );

    // Offer yang menempel alokasi draft tanpa approved_at adalah pelanggaran nyata.
    const draft = await planAllocation([batch.id]);
    await getDb().execute(
      sql`INSERT INTO offers (id, allocation_id, batch_id, partner_id, kg, price_per_kg, status, deadline_at, created_at)
          VALUES ('offer-tanpa-approval', ${draft.id}, ${batch.id}, ${offer.partnerId}, 3, 30000, 'sent', ${new Date(Date.now() + HOUR_MS)}, NOW())`,
    );
    const melanggar = await dailyReport();
    expect(melanggar.unapprovedOffersSent).toBe(1);
  });

  test("piutang per mitra memisahkan yang sudah bayar dan yang menunggak", async () => {
    const now = new Date();
    // Satu batch 120 kg terbagi ke beberapa mitra, jadi piutang tiap mitra bisa dibedakan.
    const rows = await confirmBatches([{ species: "tongkol", kg: 120, grade: "A", ice: "aman" }]);
    const plan = await planAllocation(rows.map((r) => r.id));
    await approveAllocation(plan.id);
    const offers = await listOffers();
    const overdueOffer = offers.find((offer) => offer.partnerId === "partner-resto-bahari");
    const paidOffer = offers.find((offer) => offer.partnerId === "partner-pasar-segar");
    if (!overdueOffer || !paidOffer) throw new Error("penawaran mitra tidak lengkap");

    const overdueOutcome = await respondOffer(overdueOffer.id, { action: "accept" });
    const paidOutcome = await respondOffer(paidOffer.id, { action: "accept" });
    if (overdueOutcome.status !== "accepted" || paidOutcome.status !== "accepted") {
      throw new Error("deal tidak terbentuk");
    }
    const overdue = overdueOutcome.deal;
    const paid = paidOutcome.deal;
    // Deal pertama: 3 hari tanpa pembayaran -> menunggak.
    await getDb().execute(
      sql`UPDATE deals SET created_at = ${new Date(now.getTime() - 3 * 24 * HOUR_MS)} WHERE id = ${overdue.id}`,
    );
    // Deal kedua: dibayar penuh -> lunas.
    await settleDeal(paid.id, paid.kg, paid.receivable);

    const report = await dailyReport(now);
    const overdueRow = report.receivables.find((row) => row.partnerId === overdue.partnerId);
    const paidRow = report.receivables.find((row) => row.partnerId === paid.partnerId);

    expect(overdueRow?.status).toBe("overdue");
    expect(overdueRow?.outstanding).toBeGreaterThan(0);
    expect(overdueRow?.overdueAmount).toBe(overdueRow?.outstanding ?? -1);
    expect(overdueRow?.overdueDeals).toBeGreaterThanOrEqual(1);

    expect(paidRow?.status).toBe("paid");
    expect(paidRow?.outstanding).toBe(0);
    expect(paidRow?.paid).toBe(paid.receivable);

    const sumOutstanding = report.receivables.reduce((sum, row) => sum + row.outstanding, 0);
    expect(report.totalOutstandingReceivable).toBe(sumOutstanding);
    // Piutang aliran hari ini hanya deal yang dibuat hari ini (deal menunggak sudah dimundurkan).
    expect(report.outstandingReceivable).toBe(paid.receivable - paid.receivable);
  });

  test("tutup hari membekukan laporan dan menolak penutupan kedua", async () => {
    const now = new Date();
    await confirmBatches([{ species: "tongkol", kg: 100, grade: "A", ice: "aman" }]);

    const closed = await closeDay(now);
    expect(closed.closed).toBe(true);
    expect(closed.closedAt?.getTime()).toBe(now.getTime());
    expect(closed.batches).toBe(1);

    // Batch baru sesudah penutupan tidak mengubah laporan hari yang sudah ditutup.
    await confirmBatches([{ species: "cakalang", kg: 50, grade: "B", ice: "aman" }]);
    const frozen = await getDayReport({ dateKey: closed.reportDate, now });
    expect(frozen.closed).toBe(true);
    expect(frozen.batches).toBe(1);
    expect(frozen.totalKg).toBe(100);

    const types = (await getDb().select().from(events)).map((row) => row.type);
    expect(types).toContain("day.closed");

    let failure: unknown;
    try {
      await closeDay(now);
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(ConflictError);
    expect((failure as ConflictError).code).toBe("DAY_ALREADY_CLOSED");
  });

  test("tanggal tidak valid ditolak, bukan dihitung sebagai hari ini", async () => {
    await expect(getDayReport({ dateKey: "2026-13-01" })).rejects.toThrow(/YYYY-MM-DD/);
    await expect(getDayReport({ dateKey: "2026-02-31" })).rejects.toThrow(/YYYY-MM-DD/);
    await expect(getDayReport({ dateKey: "kemarin" })).rejects.toThrow(/YYYY-MM-DD/);
  });
});

describe.skipIf(!dbUp)("route laporan harian (envelope v1)", () => {
  const app = createApp();
  beforeEach(reset);

  test("GET memberi laporan hari ini, tanggal ngawur 400, mitra 403", async () => {
    const pelelang = await loginCookie(app, "pelelang@avisa.demo");
    await confirmBatches([{ species: "tongkol", kg: 40, grade: "A", ice: "aman" }]);

    const okRes = await app.handle(
      new Request("http://localhost/api/reports/daily", { headers: { cookie: pelelang } }),
    );
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as {
      data: {
        report_date: string;
        closed: boolean;
        total_kg: number;
        total_outstanding_receivable: number;
        receivables: Array<{ partner_id: string }>;
      };
    };
    expect(body.data.total_kg).toBe(40);
    expect(body.data.closed).toBe(false);
    expect(typeof body.data.report_date).toBe("string");
    expect(typeof body.data.total_outstanding_receivable).toBe("number");
    expect(Array.isArray(body.data.receivables)).toBe(true);

    const badRes = await app.handle(
      new Request("http://localhost/api/reports/daily?date=2026-13-01", {
        headers: { cookie: pelelang },
      }),
    );
    expect(badRes.status).toBe(400);
    const badBody = (await badRes.json()) as { code: string };
    expect(badBody.code).toBe("VALIDATION_ERROR");

    const mitra = await loginCookie(app, "bahari@avisa.demo");
    const forbidden = await app.handle(
      new Request("http://localhost/api/reports/daily", { headers: { cookie: mitra } }),
    );
    expect(forbidden.status).toBe(403);
    const mitraClose = await app.handle(
      new Request("http://localhost/api/reports/daily/close", {
        method: "POST",
        headers: { cookie: mitra },
      }),
    );
    expect(mitraClose.status).toBe(403);
  });

  test("POST close menutup hari sekali; penutupan kedua 409 DAY_ALREADY_CLOSED", async () => {
    const pelelang = await loginCookie(app, "pelelang@avisa.demo");
    await confirmBatches([{ species: "tongkol", kg: 25, grade: "A", ice: "aman" }]);

    const first = await app.handle(
      new Request("http://localhost/api/reports/daily/close", {
        method: "POST",
        headers: { cookie: pelelang },
      }),
    );
    expect(first.status).toBe(200);
    const firstBody = (await first.json()) as {
      data: { closed: boolean; closed_at: string | null; report_date: string };
    };
    expect(firstBody.data.closed).toBe(true);
    expect(firstBody.data.closed_at).not.toBeNull();

    const second = await app.handle(
      new Request("http://localhost/api/reports/daily/close", {
        method: "POST",
        headers: { cookie: pelelang },
      }),
    );
    expect(second.status).toBe(409);
    const secondBody = (await second.json()) as { code: string };
    expect(secondBody.code).toBe("DAY_ALREADY_CLOSED");

    const frozen = await app.handle(
      new Request(`http://localhost/api/reports/daily?date=${firstBody.data.report_date}`, {
        headers: { cookie: pelelang },
      }),
    );
    expect(frozen.status).toBe(200);
    const frozenBody = (await frozen.json()) as {
      data: { closed: boolean; total_kg: number };
    };
    expect(frozenBody.data.closed).toBe(true);
    expect(frozenBody.data.total_kg).toBe(25);
  });
});
