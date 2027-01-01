import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { createApp } from "../src/app";
import { getDb, pingDb } from "../src/db/client";
import { setPartnerPhone } from "../src/db/repo/partners";
import {
  allocations,
  batches,
  events,
  offers as offersTable,
  outbox,
  partnerRequests,
  waPendingActions,
} from "../src/db/schema";
import {
  approveAllocation,
  approveStaleAllocations,
  confirmBatches,
  planAllocation,
} from "../src/modules/allocation/service";
import { listDeals } from "../src/modules/deals/service";
import {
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
import {
  listPendingDecisions,
  sendPendingDecisionDigest,
} from "../src/modules/wa/pending-decisions";
import { runSchedulerTick } from "../src/workers/scheduler";
import { loginCookie } from "./helpers/auth";
import { resetTestDb } from "./helpers/db";

const dbUp = await pingDb();
const BAHARI = "partner-resto-bahari";
const PASAR = "partner-pasar-segar";
const MITRA_PHONE = "6281200001111";
const PELELANG_PHONE = "6281200002222";
const originalPelelangPhone = process.env.WA_PELELANG_PHONE;
let seq = 0;
const msgId = (label: string) => `pending-decisions-${label}-${++seq}`;

async function outboxRows() {
  return getDb().select().from(outbox);
}

async function approvedOffer(kg = 20, species = "tongkol") {
  await setPartnerPhone(getDb(), BAHARI, MITRA_PHONE);
  const confirmed = await confirmBatches([{ species, kg, grade: "A", ice: "aman" }]);
  const plan = await planAllocation(confirmed.map((batch) => batch.id));
  await approveAllocation(plan.id);
  const offer = (await listOffers()).find(
    (row) => row.partnerId === BAHARI && row.kg === kg && row.status === "sent",
  );
  if (!offer) throw new Error("offer Resto Bahari tidak terbentuk");
  return offer;
}

async function escalatedNego() {
  const offer = await approvedOffer(20);
  const result = await respondOffer(offer.id, { action: "negotiate", pricePerKg: 26000 }, BAHARI);
  expect(result.status).toBe("negotiating");
  expect(await listDeals()).toHaveLength(0);
  return offer;
}

async function heldRequest() {
  await confirmBatches([{ species: "cakalang", kg: 30, grade: "A", ice: "aman" }]);
  const quote = await quotePartnerRequest(BAHARI, {
    species: "cakalang",
    kg: 10,
    grade: "A",
  });
  expect(quote.request.fulfilledKg).toBe(10);
  const held = await holdActivePartnerRequest(BAHARI);
  expect(held.status).toBe("hold");
  if (!held.request) throw new Error("permintaan tertahan tidak terbentuk");
  return held.request;
}

/** Simulasi waktu tunggu: pending dimundurkan, batas akhirnya tetap di depan. */
async function agePending(kind: string, waitingMinutes: number, expiresInMinutes: number) {
  const now = Date.now();
  await getDb()
    .update(waPendingActions)
    .set({
      createdAt: new Date(now - waitingMinutes * 60_000),
      expiresAt: new Date(now + expiresInMinutes * 60_000),
    })
    .where(eq(waPendingActions.kind, kind));
}

async function pelelangActorId(): Promise<string> {
  const rows = await getDb().select().from(waPendingActions);
  const actorId = rows.find((row) => row.role === "pelelang")?.actorId;
  if (!actorId) throw new Error("pending pelelang tidak terbentuk");
  return actorId;
}

describe.skipIf(!dbUp)("keputusan menggantung prioritas 4", () => {
  beforeEach(async () => {
    await resetTestDb({ resetRate: true, reseedPartners: true });
    process.env.WA_PELELANG_PHONE = PELELANG_PHONE;
  });

  afterEach(async () => {
    await setPartnerPhone(getDb(), BAHARI, null);
    if (originalPelelangPhone === undefined) delete process.env.WA_PELELANG_PHONE;
    else process.env.WA_PELELANG_PHONE = originalPelelangPhone;
  });

  test("mitra diam diingatkan sekali, yang sudah jawab tidak, expire lanjut antrean", async () => {
    const offer = await approvedOffer(20);
    await getDb()
      .update(offersTable)
      .set({ deadlineAt: new Date(Date.now() + 10 * 60_000) })
      .where(eq(offersTable.id, offer.id));

    await runSchedulerTick({ reminderMinutes: 15 });
    await runSchedulerTick({ reminderMinutes: 15 });
    const reminders = (await outboxRows()).filter((row) => row.dedupeKey === `remind:${offer.id}`);
    expect(reminders).toHaveLength(1);
    expect(reminders[0]?.partnerId).toBe(BAHARI);
    expect(reminders[0]?.text).toContain("Pak/Bu, mengingatkan penawaran tongkol");
    expect(reminders[0]?.text).toContain("YA");
    expect(reminders[0]?.text).toContain("TOLAK");
    expect(reminders[0]?.text).toContain("NEGO");
    expect(reminders[0]?.text).not.toContain("Halo, ini Avisa");
    expect(reminders[0]?.text).not.toContain("**");

    // Mitra menjawab nego di bawah kisaran, jadi offer tidak lagi sent dan
    // pengingat penawaran tidak boleh muncul lagi untuk offer yang sama.
    await respondOffer(offer.id, { action: "negotiate", pricePerKg: 26000 }, BAHARI);
    await runSchedulerTick({ reminderMinutes: 15 });
    expect(
      (await outboxRows()).filter((row) => row.dedupeKey === `remind:${offer.id}`),
    ).toHaveLength(1);

    // LPI diam sampai deadline lewat: nego ditutup jujur, pending dibatalkan,
    // kedua pihak dikabari sekali, lalu antrean mitra berikutnya dicarikan.
    await joinPartnerWaitlist(PASAR, { species: "tongkol", kg: 20, grade: "A" });
    await getDb()
      .update(offersTable)
      .set({ deadlineAt: new Date(Date.now() - 60_000) })
      .where(eq(offersTable.id, offer.id));
    const tick = await runSchedulerTick();
    expect(tick.expired).toBeGreaterThanOrEqual(1);
    expect((await listOffers()).find((row) => row.id === offer.id)?.status).toBe("expired");
    expect(await listDeals()).toHaveLength(0);
    const pendings = await getDb()
      .select()
      .from(waPendingActions)
      .where(eq(waPendingActions.kind, "offer.decide"));
    expect(pendings[0]?.status).toBe("cancelled");
    const rows = await outboxRows();
    expect(rows.filter((row) => row.dedupeKey === `nego-expired-mitra:${offer.id}`)).toHaveLength(
      1,
    );
    expect(
      rows.filter((row) => row.dedupeKey === `nego-expired-pelelang:${offer.id}`),
    ).toHaveLength(1);
    const mitraExpired = rows.find((row) => row.dedupeKey === `nego-expired-mitra:${offer.id}`);
    expect(mitraExpired?.text).not.toContain("27.300");
    expect(mitraExpired?.text).not.toContain("Resto Layar");
    const requests = await getDb().select().from(partnerRequests);
    expect(requests.some((row) => row.partnerId === PASAR && row.status === "hold")).toBe(true);
  });

  test("satu keputusan LPI diringkas sekali dan YA polos tetap bekerja", async () => {
    const offer = await escalatedNego();
    await agePending("offer.decide", 16, 14);
    const actorId = await pelelangActorId();

    const decisions = await listPendingDecisions(actorId);
    expect(decisions).toHaveLength(1);
    expect(decisions[0]?.kind).toBe("offer.decide");
    expect(decisions[0]?.overdue).toBe(true);
    expect(decisions[0]?.thresholdMinutes).toBe(15);

    const digest = await sendPendingDecisionDigest();
    expect(digest.sent).toBe(true);
    expect(digest.overdue).toBe(1);
    const rows = await outboxRows();
    const summaries = rows.filter((row) => row.dedupeKey.startsWith("pending-decisions:"));
    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.partnerId).toBe("pelelang");
    expect(summaries[0]?.text).toContain("ada 1 keputusan yang menunggu");
    expect(summaries[0]?.text).toContain("Nego Resto Bahari");
    expect(summaries[0]?.text).toContain("tongkol grade A 20 kg di Rp26.000/kg");
    expect(summaries[0]?.text).toContain("subtotal Rp520.000");
    expect(summaries[0]?.text).toContain("menunggu 16 menit");
    expect(summaries[0]?.text).toContain("stok tertahan 20 kg");
    expect(summaries[0]?.text).toContain("Balas YA");
    expect(summaries[0]?.text).not.toContain("**");
    expect(
      rows.filter(
        (row) => row.partnerId === BAHARI && row.text.includes("keputusan yang menunggu"),
      ),
    ).toHaveLength(0);
    const digestEvents = await getDb()
      .select()
      .from(events)
      .where(eq(events.type, "initiative.pending_decisions_digest"));
    expect(digestEvents).toHaveLength(1);

    const ya = await handleWhatsAppMessage(
      { waMessageId: msgId("lpi-ya"), fromPhone: PELELANG_PHONE, text: "YA" },
      { agentRunner: (async () => ({ text: "tidak boleh dipanggil" })) as never },
    );
    expect(ya.status).toBe("handled");
    expect((await listOffers()).find((row) => row.id === offer.id)?.status).toBe("accepted");
    const deals = await listDeals();
    expect(deals).toHaveLength(1);
    expect(deals[0]?.receivable).toBe(520000);
    expect(await listPendingDecisions(actorId)).toHaveLength(0);
  });

  test("dua keputusan: ambigu tidak mengeksekusi, nomor jelas tidak tertukar, cooldown jalan", async () => {
    const offer = await escalatedNego();
    const request = await heldRequest();
    await agePending("offer.decide", 16, 14);
    await agePending("request.decide", 11, 4);
    const actorId = await pelelangActorId();

    const decisions = await listPendingDecisions(actorId);
    expect(decisions.map((row) => row.kind)).toEqual(["offer.decide", "request.decide"]);
    expect(decisions.every((row) => row.overdue)).toBe(true);

    const ticks = await Promise.all([runSchedulerTick(), runSchedulerTick()]);
    expect(ticks.reduce((sum, tick) => sum + tick.pendingDecisionDigests, 0)).toBe(1);
    let rows = await outboxRows();
    const summaries = rows.filter((row) => row.dedupeKey.startsWith("pending-decisions:"));
    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.text).toContain("ada 2 keputusan yang menunggu");
    expect(summaries[0]?.text).toContain("1. Nego Resto Bahari");
    expect(summaries[0]?.text).toContain("2. Permintaan Resto Bahari");
    expect(summaries[0]?.text).toContain("YA 1");
    expect(summaries[0]?.text).toContain("Balas YA saja tidak saya jalankan");
    expect(
      rows.filter(
        (row) => row.partnerId === BAHARI && row.text.includes("keputusan yang menunggu"),
      ),
    ).toHaveLength(0);

    const ambiguous = await handleWhatsAppMessage(
      { waMessageId: msgId("lpi-ya-ambigu"), fromPhone: PELELANG_PHONE, text: "YA" },
      { agentRunner: (async () => ({ text: "tidak boleh dipanggil" })) as never },
    );
    expect(ambiguous.status).toBe("handled");
    expect(await listDeals()).toHaveLength(0);
    expect((await listOffers()).find((row) => row.id === offer.id)?.status).toBe("negotiating");
    expect(
      (await getDb().select().from(partnerRequests)).find((row) => row.id === request.id)?.status,
    ).toBe("hold");

    const clear = await handleWhatsAppMessage(
      { waMessageId: msgId("lpi-ya-2"), fromPhone: PELELANG_PHONE, text: "YA 2" },
      { agentRunner: (async () => ({ text: "tidak boleh dipanggil" })) as never },
    );
    expect(clear.status).toBe("handled");
    const deals = await listDeals();
    expect(deals).toHaveLength(1);
    expect(deals[0]?.kg).toBe(10);
    expect(deals[0]?.pricePerKg).toBe(30000);
    expect((await listOffers()).find((row) => row.id === offer.id)?.status).toBe("negotiating");
    expect(await listPendingDecisions(actorId)).toHaveLength(1);
    expect((await listPendingDecisions(actorId))[0]?.kind).toBe("offer.decide");

    const cooldown = await sendPendingDecisionDigest();
    expect(cooldown.sent).toBe(false);
    expect(cooldown.reason).toBe("cooldown");
    rows = await outboxRows();
    expect(rows.filter((row) => row.dedupeKey.startsWith("pending-decisions:"))).toHaveLength(1);
    const mitraConfirm = rows.filter((row) => row.dedupeKey.startsWith("request-approved-mitra:"));
    expect(mitraConfirm).toHaveLength(1);
    expect(mitraConfirm[0]?.text).not.toContain("27.300");
    expect(mitraConfirm[0]?.text).not.toContain("Rencana alokasi");
  });

  test("kill switch mematikan digest inisiatif, pengingat offer deterministik tetap jalan", async () => {
    const offer = await approvedOffer(20);
    await getDb()
      .update(offersTable)
      .set({ deadlineAt: new Date(Date.now() + 10 * 60_000) })
      .where(eq(offersTable.id, offer.id));
    await respondOffer(offer.id, { action: "negotiate", pricePerKg: 26000 }, BAHARI);
    await agePending("offer.decide", 16, 14);

    // Offer kedua yang belum dijawab mitra untuk membuktikan reminder lama
    // tidak ikut mati oleh kill switch inisiatif.
    const second = await approvedOffer(10, "cakalang");
    await getDb()
      .update(offersTable)
      .set({ deadlineAt: new Date(Date.now() + 10 * 60_000) })
      .where(eq(offersTable.id, second.id));

    const tick = await runSchedulerTick({ initiativeEnabled: false, reminderMinutes: 15 });
    expect(tick.pendingDecisionDigests).toBe(0);
    const rows = await outboxRows();
    expect(rows.filter((row) => row.dedupeKey.startsWith("pending-decisions:"))).toHaveLength(0);
    expect(rows.filter((row) => row.dedupeKey === `remind:${second.id}`)).toHaveLength(1);
    expect(await listDeals()).toHaveLength(0);
  });

  test("diam tidak jadi izin: batch kritis dan permintaan kedaluwarsa ditutup jujur", async () => {
    const [batch] = await confirmBatches([{ species: "tongkol", kg: 25, grade: "A", ice: "aman" }]);
    await getDb()
      .update(batches)
      .set({ landedAt: new Date(Date.now() - 315 * 60_000) })
      .where(eq(batches.id, batch!.id));
    const scan = await scanCriticalBatches();
    expect(scan.alerts).toHaveLength(1);
    const alert = scan.alerts[0]!.alert;
    await agePending("batch.rescue", 11, 4);
    const actorId = await pelelangActorId();
    const decisions = await listPendingDecisions(actorId);
    expect(decisions[0]?.kind).toBe("batch.rescue");
    expect(decisions[0]?.thresholdMinutes).toBe(10);
    expect(decisions[0]?.overdue).toBe(true);

    const expired = await expireCriticalBatchAlerts(new Date(Date.now() + 16 * 60_000));
    expect(expired).toHaveLength(1);
    expect(await listOffers()).toHaveLength(0);
    expect(await listDeals()).toHaveLength(0);
    let rows = await outboxRows();
    expect(
      rows.filter((row) => row.dedupeKey === `critical-batch-expired:${alert.id}`),
    ).toHaveLength(1);
    expect(await listPendingDecisions(actorId)).toHaveLength(0);

    await resetTestDb({ resetRate: true, reseedPartners: true });
    await setPartnerPhone(getDb(), BAHARI, MITRA_PHONE);
    const request = await heldRequest();
    await getDb()
      .update(partnerRequests)
      .set({ holdExpiresAt: new Date(Date.now() - 60_000) })
      .where(eq(partnerRequests.id, request.id));
    await runSchedulerTick();
    expect(
      (await getDb().select().from(partnerRequests)).find((row) => row.id === request.id)?.status,
    ).toBe("expired");
    expect(await listDeals()).toHaveLength(0);
    rows = await outboxRows();
    expect(
      rows.filter((row) => row.dedupeKey === `request-expired-mitra:${request.id}`),
    ).toHaveLength(1);
    expect(
      rows.filter((row) => row.dedupeKey === `request-expired-pelelang:${request.id}`),
    ).toHaveLength(1);
  });

  test("auto-approve default mati, aktif hanya dari konfigurasi eksplisit dan dilaporkan", async () => {
    const [batch] = await confirmBatches([{ species: "tongkol", kg: 20, grade: "A", ice: "aman" }]);
    const plan = await planAllocation([batch!.id]);
    await getDb()
      .update(allocations)
      .set({ createdAt: new Date(Date.now() - 3 * 60 * 60_000) })
      .where(eq(allocations.id, plan.id));

    const tick = await runSchedulerTick();
    expect(tick.autoApproved).toBe(0);
    expect(
      (await getDb().select().from(allocations)).find((row) => row.id === plan.id)?.status,
    ).toBe("draft");

    const result = await approveStaleAllocations({
      minutes: 60,
      now: new Date(Date.now() + 10 * 60_000),
    });
    expect(result.approved).toContain(plan.id);
    const rows = await outboxRows();
    const report = rows.find((row) => row.dedupeKey === `auto-approve:${plan.id}`);
    expect(report?.text).toContain("Aturan cadangan aktif");
    expect(report?.text).not.toContain(plan.id);
    const autoEvents = await getDb()
      .select()
      .from(events)
      .where(eq(events.type, "allocation.auto_approved"));
    expect(autoEvents).toHaveLength(1);
  });

  test("endpoint keputusan: LPI lihat daftar, mitra hanya status miliknya", async () => {
    const app = createApp();
    await escalatedNego();
    await heldRequest();
    await agePending("offer.decide", 16, 14);
    await agePending("request.decide", 11, 4);

    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const pelelangRes = await app.handle(
      new Request("http://localhost/api/decisions/pending", {
        headers: { cookie: pelelangCookie },
      }),
    );
    expect(pelelangRes.status).toBe(200);
    const pelelangBody = (await pelelangRes.json()) as {
      data: {
        role: string;
        items: Array<{ number: number; kind: string; message: string }>;
        message: string;
      };
    };
    expect(pelelangBody.data.role).toBe("pelelang");
    expect(pelelangBody.data.items.map((item) => item.number)).toEqual([1, 2]);
    expect(pelelangBody.data.items.map((item) => item.kind)).toEqual([
      "offer.decide",
      "request.decide",
    ]);
    expect(pelelangBody.data.message).toContain("ada 2 keputusan yang menunggu");
    expect(pelelangBody.data.message).not.toContain("**");

    const mitraCookie = await loginCookie(app, "bahari@avisa.demo");
    const mitraRes = await app.handle(
      new Request("http://localhost/api/decisions/pending", {
        headers: { cookie: mitraCookie },
      }),
    );
    expect(mitraRes.status).toBe(200);
    const mitraBody = (await mitraRes.json()) as {
      data: {
        role: string;
        items: Array<{ kind: string; message: string }>;
        message: string;
      };
    };
    expect(mitraBody.data.role).toBe("mitra");
    expect(mitraBody.data.items.map((item) => item.kind)).toEqual(["nego", "request"]);
    expect(mitraBody.data.message).toContain("masih menunggu keputusan pelelang");
    expect(mitraBody.data.message).toContain(
      "jatahnya sudah saya tahan dan masih menunggu keputusan pelelang",
    );
    expect(mitraBody.data.message).not.toContain("27.300");
    expect(mitraBody.data.message).not.toContain("Rencana alokasi");
    expect(mitraBody.data.message).not.toContain("Resto Layar");
    expect(mitraBody.data.message).not.toContain("**");
  });
});
