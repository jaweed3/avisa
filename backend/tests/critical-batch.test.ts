import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { getDb, pingDb } from "../src/db/client";
import { setPartnerPhone } from "../src/db/repo/partners";
import {
  agentTrace,
  batches,
  criticalBatchAlerts,
  events,
  offers,
  outbox,
  partnerDemands,
  partners,
} from "../src/db/schema";
import {
  approveAllocation,
  confirmBatches,
  planAllocation,
} from "../src/modules/allocation/service";
import { listDeals } from "../src/modules/deals/service";
import {
  decideCriticalBatchAlert,
  expireCriticalBatchAlerts,
  scanCriticalBatches,
} from "../src/modules/initiative/critical-batch";
import { listOffers, respondOffer } from "../src/modules/offers/service";
import {
  holdActivePartnerRequest,
  joinPartnerWaitlist,
  quotePartnerRequest,
} from "../src/modules/requests/service";
import { handleWhatsAppMessage } from "../src/modules/wa/inbound";
import { runSchedulerTick } from "../src/workers/scheduler";
import { resetTestDb } from "./helpers/db";

const dbUp = await pingDb();
const BAHARI = "partner-resto-bahari";
const PASAR = "partner-pasar-segar";
const PENGOLAH = "partner-pengolah-pindang";
const MITRA_PHONE = "6281200001111";
const PELELANG_PHONE = "6281200002222";
const originalPelelangPhone = process.env.WA_PELELANG_PHONE;
let seq = 0;
const msgId = (label: string) => `critical-${label}-${++seq}`;

/** Batch grade A aman sisa segar 45 menit, simulasi waktu masuk dimundurkan. */
async function criticalBatch(kg = 25, extra: Record<string, unknown> = {}) {
  const [batch] = await confirmBatches([
    { species: "tongkol", kg, grade: "A", ice: "aman", ...extra } as never,
  ]);
  await getDb()
    .update(batches)
    .set({ landedAt: new Date(Date.now() - 315 * 60_000) })
    .where(eq(batches.id, batch!.id));
  return batch!;
}

describe.skipIf(!dbUp)("inisiatif batch kritis", () => {
  beforeEach(async () => {
    await resetTestDb({ resetRate: true, reseedPartners: true });
    process.env.WA_PELELANG_PHONE = PELELANG_PHONE;
    await setPartnerPhone(getDb(), BAHARI, MITRA_PHONE);
  });
  afterEach(async () => {
    await setPartnerPhone(getDb(), BAHARI, null);
    if (originalPelelangPhone === undefined) delete process.env.WA_PELELANG_PHONE;
    else process.env.WA_PELELANG_PHONE = originalPelelangPhone;
  });

  test("batch kritis memicu satu alert, tick bersamaan tidak dobel, YA LPI menerbitkan offer", async () => {
    const batch = await criticalBatch();
    const scans = await Promise.all([scanCriticalBatches(), scanCriticalBatches()]);
    expect(scans.flatMap((scan) => scan.alerts)).toHaveLength(1);
    const alerts = await getDb().select().from(criticalBatchAlerts);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.batchId).toBe(batch.id);
    expect(alerts[0]?.partnerId).toBe(BAHARI);
    expect(alerts[0]?.kg).toBe(25);
    expect(alerts[0]?.pricePerKg).toBe(30000);
    expect(await listOffers()).toHaveLength(0);
    expect(await listDeals()).toHaveLength(0);

    const out = await getDb().select().from(outbox);
    const lpi = out.find((row) => row.dedupeKey.startsWith("critical-batch:"));
    expect(lpi?.partnerId).toBe("pelelang");
    expect(lpi?.text).toContain("sisa tongkol grade A 25 kg belum teralokasi");
    expect(lpi?.text).toContain("sisa segarnya sekitar 45 menit");
    expect(lpi?.text).toContain("Resto Bahari 25 kg di Rp30.000/kg");
    expect(lpi?.text).toContain("Stoknya belum saya tahan");
    expect(lpi?.text).not.toContain("**");
    expect(out.filter((row) => row.partnerId === BAHARI)).toHaveLength(0);
    const trace = await getDb().select().from(agentTrace);
    expect(trace.some((row) => row.tool === "initiative.critical_batch")).toBe(true);
    const eventRows = await getDb().select().from(events);
    expect(eventRows.some((row) => row.type === "initiative.critical_batch_detected")).toBe(true);

    const ya = await handleWhatsAppMessage(
      { waMessageId: msgId("lpi-ya"), fromPhone: PELELANG_PHONE, text: "YA" },
      { agentRunner: (async () => ({ text: "tidak boleh dipanggil" })) as never },
    );
    expect(ya.status).toBe("handled");
    const offerRows = await listOffers();
    expect(offerRows).toHaveLength(1);
    expect(offerRows[0]?.partnerId).toBe(BAHARI);
    expect(offerRows[0]?.status).toBe("sent");
    expect(await listDeals()).toHaveLength(0);
    const mitraNews = (await getDb().select().from(outbox)).filter(
      (row) => row.partnerId === BAHARI,
    );
    expect(mitraNews.some((row) => row.text.includes("25 kg"))).toBe(true);
    expect(mitraNews.every((row) => !row.text.includes("27.300"))).toBe(true);
    expect(mitraNews.every((row) => !row.text.includes("Rencana alokasi"))).toBe(true);

    const outcome = await respondOffer(offerRows[0]!.id, { action: "accept" }, BAHARI);
    expect(outcome.status).toBe("accepted");
    const deals = await listDeals();
    expect(deals).toHaveLength(1);
    expect(deals[0]?.receivable).toBe(750000);
  });

  test("batch segar, terikat, tertutup offer, dan tertahan request tidak memicu alert", async () => {
    await confirmBatches([{ species: "tongkol", kg: 25, grade: "A", ice: "aman" }]);
    expect((await scanCriticalBatches()).alerts).toHaveLength(0);

    await resetTestDb({ resetRate: true, reseedPartners: true });
    await criticalBatch(25, { boundPartnerId: BAHARI, boundReason: "langganan" });
    expect((await scanCriticalBatches()).alerts).toHaveLength(0);

    await resetTestDb({ resetRate: true, reseedPartners: true });
    const covered = await criticalBatch(25);
    const plan = await planAllocation([covered.id]);
    await approveAllocation(plan.id);
    expect((await getDb().select().from(offers)).length).toBeGreaterThan(0);
    expect((await scanCriticalBatches()).alerts).toHaveLength(0);

    await resetTestDb({ resetRate: true, reseedPartners: true });
    await setPartnerPhone(getDb(), BAHARI, MITRA_PHONE);
    await criticalBatch(25);
    await quotePartnerRequest(BAHARI, { species: "tongkol", kg: 25, grade: "A" });
    const held = await holdActivePartnerRequest(BAHARI);
    expect(held.status).toBe("hold");
    expect((await scanCriticalBatches()).alerts).toHaveLength(0);
  });

  test("kill switch, budget harian, TIDAK tidak spam, LPI diam tidak jadi izin", async () => {
    await criticalBatch();
    expect((await scanCriticalBatches({ enabled: false })).alerts).toHaveLength(0);
    expect((await scanCriticalBatches({ dailyMax: 0 })).alerts).toHaveLength(0);

    const scan = await scanCriticalBatches();
    expect(scan.alerts).toHaveLength(1);
    const alert = scan.alerts[0]!.alert;
    const rejected = await decideCriticalBatchAlert(alert.id, "reject");
    expect(rejected.status).toBe("rejected");
    expect(await listOffers()).toHaveLength(0);
    // Kondisi sama sesudah cooldown tetap tidak diingatkan berulang.
    const later = new Date(Date.now() + 31 * 60_000);
    expect((await scanCriticalBatches({ now: later })).alerts).toHaveLength(0);
    expect(await getDb().select().from(criticalBatchAlerts)).toHaveLength(1);

    await resetTestDb({ resetRate: true, reseedPartners: true });
    await criticalBatch();
    const second = await scanCriticalBatches();
    expect(second.alerts).toHaveLength(1);
    const expired = await expireCriticalBatchAlerts(new Date(Date.now() + 16 * 60_000));
    expect(expired).toHaveLength(1);
    expect(await listOffers()).toHaveLength(0);
    expect(await listDeals()).toHaveLength(0);
  });

  test("antrean tunggu didahulukan dan kapasitas mitra dihormati", async () => {
    await joinPartnerWaitlist(PASAR, {
      species: "tongkol",
      kg: 25,
      grade: "A",
      maxPricePerKg: 27000,
    });
    await criticalBatch();
    const scan = await scanCriticalBatches();
    expect(scan.alerts).toHaveLength(1);
    expect(scan.alerts[0]?.option.partner.id).toBe(PASAR);
    expect(scan.alerts[0]?.option.waitlist?.partnerId).toBe(PASAR);
    expect(scan.alerts[0]?.option.pricePerKg).toBe(27000);
    expect(scan.alerts[0]?.message).toContain("sedang antre");

    await resetTestDb({ resetRate: true, reseedPartners: true });
    await getDb().update(partners).set({ capacityKg: 10 }).where(eq(partners.id, BAHARI));
    await getDb()
      .update(partners)
      .set({ capacityKg: 0 })
      .where(eq(partners.id, "partner-resto-layar"));
    await getDb()
      .update(partners)
      .set({ capacityKg: 0 })
      .where(eq(partners.id, "partner-pasar-subuh"));
    await criticalBatch();
    const capped = await scanCriticalBatches();
    expect(capped.alerts[0]?.option.partner.id).toBe(PASAR);
    expect(capped.alerts[0]?.option.kg).toBe(25);
    // Bahari kapasitasnya tinggal 10 kg, jadi tidak dipilih untuk 25 kg.
    expect(capped.alerts[0]?.backup?.partner.id).not.toBe(BAHARI);
  });

  test("turun grade dan harga bawah batas hanya jalan sesudah YA LPI", async () => {
    await getDb()
      .update(partnerDemands)
      .set({ active: false })
      .where(eq(partnerDemands.grade, "A"));
    await joinPartnerWaitlist(PENGOLAH, {
      species: "tongkol",
      kg: 25,
      grade: "B",
      maxPricePerKg: 10000,
    });
    const batch = await criticalBatch();
    const scan = await scanCriticalBatches();
    expect(scan.alerts).toHaveLength(1);
    const result = scan.alerts[0]!;
    expect(result.option.partner.id).toBe(PENGOLAH);
    expect(result.option.downgrade).toBe(true);
    expect(result.option.belowFloor).toBe(true);
    expect(result.message).toContain("turun grade ke B");
    expect(result.message).toContain("di bawah kisaran");
    expect(result.message).not.toContain("10.350");
    let batchRow = (await getDb().select().from(batches)).find((row) => row.id === batch.id);
    expect(batchRow?.grade).toBe("A");
    expect(await listOffers()).toHaveLength(0);

    const decided = await decideCriticalBatchAlert(result.alert.id, "accept");
    expect(decided.status).toBe("approved");
    batchRow = (await getDb().select().from(batches)).find((row) => row.id === batch.id);
    expect(batchRow?.grade).toBe("B");
    const offerRows = await listOffers();
    expect(offerRows).toHaveLength(1);
    expect(offerRows[0]?.partnerId).toBe(PENGOLAH);
    expect(offerRows[0]?.pricePerKg).toBe(10000);
    expect(await listDeals()).toHaveLength(0);
  });

  test("scan yang sama mengurangi kapasitas tentatif antar alert", async () => {
    await criticalBatch(50);
    await criticalBatch(50);
    const scan = await scanCriticalBatches();
    expect(scan.alerts.length).toBeGreaterThan(1);
    const partnerRows = await getDb().select().from(partners);
    const capacity = new Map(partnerRows.map((row) => [row.id, row.capacityKg]));
    const proposed = new Map<string, number>();
    for (const alert of scan.alerts) {
      proposed.set(
        alert.option.partner.id,
        (proposed.get(alert.option.partner.id) ?? 0) + alert.option.kg,
      );
    }
    for (const [partnerId, kg] of proposed) {
      expect(kg).toBeLessThanOrEqual((capacity.get(partnerId) ?? 0) + 1e-9);
    }
  });

  test("scheduler memicu alert sekali dan kill switch scheduler menghormati env override", async () => {
    await criticalBatch();
    const tick = await runSchedulerTick({ initiativeEnabled: false });
    expect(tick.criticalAlerts).toBe(0);
    const tick2 = await runSchedulerTick();
    expect(tick2.criticalAlerts).toBe(1);
    const tick3 = await runSchedulerTick();
    expect(tick3.criticalAlerts).toBe(0);
  });
});
