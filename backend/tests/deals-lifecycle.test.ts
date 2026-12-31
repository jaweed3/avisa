import { beforeEach, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { getDb, pingDb } from "../src/db/client";
import { migrate } from "../src/db/migrate";
import { findOutboxByDedupeKey } from "../src/db/repo/outbox";
import { events, outbox } from "../src/db/schema";
import { seedPartners } from "../src/db/seed";
import { PELELANG_ID } from "../src/infra/whatsapp/mode";
import {
  approveAllocation,
  confirmBatches,
  listSupply,
  planAllocation,
} from "../src/modules/allocation/service";
import {
  cancelDeal,
  listDeals,
  payDealOutstanding,
  releaseExpiredDealHolds,
  settleDeal,
} from "../src/modules/deals/service";
import { ValidationError } from "../src/shared/errors";
import { listOffers, respondOffer } from "../src/modules/offers/service";
import { runSchedulerTick } from "../src/workers/scheduler";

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

/** Batch kecil 10 kg grade A: satu baris alokasi, satu penawaran, satu deal. */
async function lockedDeal(kg = 10) {
  const rows = await confirmBatches([{ species: "tongkol", kg, grade: "A", ice: "aman" }]);
  const plan = await planAllocation(rows.map((r) => r.id));
  await approveAllocation(plan.id);
  // Ambil penawaran yang masih terbuka; urutan baris offer tidak dijamin database.
  const offer = (await listOffers()).find((item) => item.status === "sent");
  if (!offer) throw new Error("penawaran kosong");
  const outcome = await respondOffer(offer.id, { action: "accept" });
  if (outcome.status !== "accepted") throw new Error("deal tidak terbentuk");
  return { deal: outcome.deal, offer, batchId: rows[0]?.id ?? offer.batchId };
}

async function backdateDeal(dealId: string, date: Date): Promise<void> {
  await getDb().execute(sql`UPDATE deals SET created_at = ${date} WHERE id = ${dealId}`);
}

describe.skipIf(!dbUp)("deal: konfirmasi ke pelelang, piutang, dan batas waktu reservasi", () => {
  beforeEach(reset);

  test("deal terkunci mengabari mitra dan pelelang", async () => {
    const { deal } = await lockedDeal();
    const keMitra = await findOutboxByDedupeKey(getDb(), `deal:${deal.id}`);
    const kePelelang = await findOutboxByDedupeKey(getDb(), `deal-locked-pelelang:${deal.id}`);
    expect(keMitra?.partnerId).toBe(deal.partnerId);
    expect(kePelelang?.partnerId).toBe(PELELANG_ID);
    expect(kePelelang?.text).toContain(String(deal.kg));
    expect(kePelelang?.text.toLowerCase()).toContain("terkunci");
  });

  test("settle mengabari mitra dan pelelang, listDeals menandai lunas", async () => {
    const { deal } = await lockedDeal();
    const settled = await settleDeal(deal.id, 9.4, Math.round(9.4 * deal.pricePerKg));
    expect(settled.outstanding).toBe(0);

    const keMitra = await findOutboxByDedupeKey(getDb(), `deal-settled:${deal.id}`);
    const kePelelang = await findOutboxByDedupeKey(getDb(), `deal-settled-pelelang:${deal.id}`);
    expect(keMitra?.partnerId).toBe(deal.partnerId);
    expect(kePelelang?.partnerId).toBe(PELELANG_ID);

    const view = (await listDeals()).find((row) => row.id === deal.id);
    expect(view?.paymentStatus).toBe("paid");
    expect(view?.outstanding).toBe(0);
    expect(view?.overdueDays).toBe(0);
  });

  test("settle menolak pembayaran yang melebihi tagihan akhir", async () => {
    const { deal } = await lockedDeal();
    await expect(settleDeal(deal.id, 9.4, deal.receivable)).rejects.toBeInstanceOf(ValidationError);
    const stored = (await listDeals()).find((row) => row.id === deal.id);
    expect(stored?.status).toBe("locked");
  });

  test("pelunasan lanjutan menurunkan piutang deal settled", async () => {
    const { deal } = await lockedDeal();
    const half = Math.round(deal.receivable / 2);
    await settleDeal(deal.id, deal.kg, half);

    const lunas = await payDealOutstanding(deal.id, deal.receivable - half);
    expect(lunas.outstanding).toBe(0);

    const view = (await listDeals()).find((row) => row.id === deal.id);
    expect(view?.paymentStatus).toBe("paid");
    expect(view?.outstanding).toBe(0);
  });

  test("settle dengan pembayaran sebagian tercatat sebagai piutang belum jatuh tempo", async () => {
    const { deal } = await lockedDeal();
    const settled = await settleDeal(deal.id, 10, Math.round(deal.receivable / 2));
    expect(settled.outstanding).toBe(deal.receivable - Math.round(deal.receivable / 2));

    const view = (await listDeals()).find((row) => row.id === deal.id);
    expect(view?.paymentStatus).toBe("outstanding");
    expect(view?.outstanding).toBe(settled.outstanding);
    const kePelelang = await findOutboxByDedupeKey(getDb(), `deal-settled-pelelang:${deal.id}`);
    expect(kePelelang?.text.toLowerCase()).toContain("menunggak");
  });

  test("deal tua yang belum dibayar tercatat menunggak", async () => {
    const { deal } = await lockedDeal();
    const now = new Date();
    await backdateDeal(deal.id, new Date(now.getTime() - 3 * 24 * 60 * 60_000));

    const view = (await listDeals(undefined, now)).find((row) => row.id === deal.id);
    expect(view?.paymentStatus).toBe("overdue");
    expect(view?.overdueDays).toBe(2);
    expect(view?.outstanding).toBe(deal.receivable);
  });

  test("cancel manual juga mengabari pelelang", async () => {
    const { deal } = await lockedDeal();
    await cancelDeal(deal.id, "mitra tidak jadi ambil");
    const kePelelang = await findOutboxByDedupeKey(getDb(), `deal-cancel-pelelang:${deal.id}`);
    expect(kePelelang?.partnerId).toBe(PELELANG_ID);
    expect(kePelelang?.text).toContain("dibatalkan");
  });

  test("reservasi deal lewat batas waktu dilepas, stok bebas lagi", async () => {
    const { deal, batchId } = await lockedDeal(10);
    const now = new Date();
    await backdateDeal(deal.id, new Date(now.getTime() - 180 * 60_000));

    const result = await releaseExpiredDealHolds({ now, timeoutMinutes: 120 });
    expect(result.released).toEqual([deal.id]);
    expect(result.needsDecision).toEqual([]);

    const stored = (await listDeals(undefined, now)).find((row) => row.id === deal.id);
    expect(stored?.status).toBe("cancelled");
    expect(stored?.receivable).toBe(0);
    expect(stored?.outstanding).toBe(0);

    const types = (await getDb().select().from(events)).map((row) => row.type);
    expect(types).toContain("deal.hold_expired");
    expect(await findOutboxByDedupeKey(getDb(), `deal-hold-expired:${deal.id}`)).toHaveProperty(
      "partnerId",
      PELELANG_ID,
    );
    expect(await findOutboxByDedupeKey(getDb(), `deal-cancel:${deal.id}`)).not.toBeNull();

    const supply = await listSupply(now);
    expect(supply.find((item) => item.batch.id === batchId)?.remainingKg).toBe(10);
  });

  test("reservasi yang sudah menerima pembayaran tidak dibatalkan mesin", async () => {
    const { deal } = await lockedDeal(10);
    const now = new Date();
    await backdateDeal(deal.id, new Date(now.getTime() - 180 * 60_000));
    await getDb().execute(sql`UPDATE deals SET paid_amount = 50000 WHERE id = ${deal.id}`);

    const result = await releaseExpiredDealHolds({ now, timeoutMinutes: 120 });
    expect(result.released).toEqual([]);
    expect(result.needsDecision).toEqual([deal.id]);

    const stored = (await listDeals(undefined, now)).find((row) => row.id === deal.id);
    expect(stored?.status).toBe("locked");
    const kePelelang = await findOutboxByDedupeKey(getDb(), `deal-hold-decision:${deal.id}`);
    expect(kePelelang?.partnerId).toBe(PELELANG_ID);
    expect(kePelelang?.text.toLowerCase()).toContain("keputusan");
  });

  test("scheduler melepas reservasi deal yang lewat batas waktu", async () => {
    const { deal } = await lockedDeal(10);
    const now = new Date();
    await backdateDeal(deal.id, new Date(now.getTime() - 180 * 60_000));

    const tick = await runSchedulerTick({
      now,
      dealHoldTimeoutMinutes: 120,
      autoDowngradeEnabled: false,
    });
    expect(tick.holdReleased).toBe(1);
    expect(tick.holdsNeedingDecision).toBe(0);
    expect((await listDeals(undefined, now)).find((row) => row.id === deal.id)?.status).toBe(
      "cancelled",
    );
  });

  test("pelepasan dibatasi per putaran dan bisa dimatikan lewat timeout 0", async () => {
    const first = await lockedDeal(10);
    const second = await lockedDeal(10);
    const now = new Date();
    const old = new Date(now.getTime() - 180 * 60_000);
    await backdateDeal(first.deal.id, old);
    await backdateDeal(second.deal.id, old);

    const off = await releaseExpiredDealHolds({ now, timeoutMinutes: 0 });
    expect(off.released).toEqual([]);
    expect(off.needsDecision).toEqual([]);

    const limited = await releaseExpiredDealHolds({ now, timeoutMinutes: 120, maxPerTick: 1 });
    expect(limited.released).toHaveLength(1);
    expect(limited.skipped.some((item) => item.reason.includes("batas"))).toBe(true);

    const rest = await releaseExpiredDealHolds({ now, timeoutMinutes: 120 });
    expect(rest.released).toHaveLength(1);
    expect(
      (await getDb().select().from(outbox)).filter((row) =>
        row.dedupeKey.startsWith("deal-hold-expired:"),
      ),
    ).toHaveLength(2);
  });
});
