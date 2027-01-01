import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { getDb, pingDb } from "../src/db/client";
import { sumCommittedKgByBatch } from "../src/db/repo/allocations";
import { setPartnerPhone } from "../src/db/repo/partners";
import { offers, outbox, partnerRequests, partnerWaitlist } from "../src/db/schema";
import {
  approveAllocation,
  confirmBatches,
  planAllocation,
} from "../src/modules/allocation/service";
import { listDeals } from "../src/modules/deals/service";
import { expireOffers, listOffers, respondOffer } from "../src/modules/offers/service";
import {
  cancelPartnerWaitlist,
  decidePartnerRequest,
  expirePartnerRequests,
  expirePartnerWaitlist,
  holdActivePartnerRequest,
  joinPartnerWaitlist,
  matchPartnerWaitlist,
  quotePartnerRequest,
} from "../src/modules/requests/service";
import { handleWhatsAppMessage } from "../src/modules/wa/inbound";
import { resetTestDb } from "./helpers/db";

const dbUp = await pingDb();
const FIRST = "partner-resto-bahari";
const SECOND = "partner-resto-layar";
const THIRD = "partner-pasar-segar";
const MITRA_PHONE = "6281200001111";
const PELELANG_PHONE = "6281200002222";
const originalPelelangPhone = process.env.WA_PELELANG_PHONE;
let seq = 0;
const msgId = (label: string) => `waitlist-${label}-${++seq}`;
const rows = () => getDb().select().from(outbox);
const waitlistRows = () => getDb().select().from(partnerWaitlist);
const requestRows = () => getDb().select().from(partnerRequests);

describe.skipIf(!dbUp)("antrean tunggu mitra", () => {
  beforeEach(async () => {
    await resetTestDb({ resetRate: true, reseedPartners: true });
    process.env.WA_PELELANG_PHONE = PELELANG_PHONE;
    await setPartnerPhone(getDb(), FIRST, MITRA_PHONE);
  });
  afterEach(async () => {
    await setPartnerPhone(getDb(), FIRST, null);
    if (originalPelelangPhone === undefined) delete process.env.WA_PELELANG_PHONE;
    else process.env.WA_PELELANG_PHONE = originalPelelangPhone;
  });

  test("stok kosong ANTRI, intake baru menahan jatah, LPI YA kunci deal", async () => {
    const quote = await quotePartnerRequest(FIRST, { species: "tongol", kg: 30, grade: "A" });
    expect(quote.request.fulfilledKg).toBe(0);
    expect(quote.message).toContain("balas *ANTRI*");
    expect(quote.message).not.toContain("**");
    const antri = await handleWhatsAppMessage({
      waMessageId: msgId("antri"),
      fromPhone: MITRA_PHONE,
      text: "ANTRI",
    });
    expect(antri.status).toBe("handled");
    let queue = await waitlistRows();
    expect(queue).toHaveLength(1);
    expect(queue[0]?.status).toBe("waiting");
    expect(queue[0]?.remainingKg).toBe(30);
    // Antrean sama tidak dobel, koreksi memperbarui kilo.
    await joinPartnerWaitlist(FIRST, { species: "tongkol", kg: 30, grade: "A" });
    expect(await waitlistRows()).toHaveLength(1);

    const [batch] = await confirmBatches([{ species: "tongkol", kg: 50, grade: "A", ice: "aman" }]);
    queue = await waitlistRows();
    expect(queue[0]?.status).toBe("matched");
    const requests = await requestRows();
    const held = requests.find((row) => row.source === "waitlist_full");
    expect(held?.status).toBe("hold");
    expect(held?.fulfilledKg).toBe(30);
    expect(await listDeals()).toHaveLength(0);
    expect((await sumCommittedKgByBatch(getDb(), [batch!.id])).get(batch!.id)).toBe(30);
    const out = await rows();
    const mitraNews = out.find(
      (row) =>
        row.dedupeKey.startsWith("waitlist-") || row.dedupeKey.startsWith("request-hold-mitra:"),
    );
    expect(mitraNews?.text).toContain("yang Bapak/Ibu tunggu sudah ada");
    expect(mitraNews?.text).not.toContain("50 kg");
    expect(mitraNews?.text).not.toContain("27.300");
    expect(mitraNews?.text).not.toContain("Resto Layar");
    const decision = out.find((row) => row.dedupeKey.startsWith("request-decide:"));
    expect(decision?.partnerId).toBe("pelelang");
    expect(decision?.text).toContain("antrean tunggu");

    const ya = await handleWhatsAppMessage(
      { waMessageId: msgId("lpi-ya"), fromPhone: PELELANG_PHONE, text: "YA" },
      { agentRunner: (async () => ({ text: "tidak boleh dipanggil" })) as never },
    );
    expect(ya.status).toBe("handled");
    const deals = await listDeals();
    expect(deals).toHaveLength(1);
    expect(deals[0]?.kg).toBe(30);
    expect(deals[0]?.receivable).toBe(900000);
    queue = await waitlistRows();
    expect(queue[0]?.status).toBe("fulfilled");
    expect(queue[0]?.remainingKg).toBe(0);
  });

  test("urutan adil, permintaan langsung tidak menyerobot, pemicu bersamaan tidak dobel", async () => {
    await joinPartnerWaitlist(FIRST, { species: "tongkol", kg: 30, grade: "A" });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await joinPartnerWaitlist(SECOND, { species: "tongkol", kg: 30, grade: "A" });
    const [batch] = await confirmBatches([{ species: "tongkol", kg: 30, grade: "A", ice: "aman" }]);
    const queue = await waitlistRows();
    expect(queue.find((row) => row.partnerId === FIRST)?.status).toBe("matched");
    expect(queue.find((row) => row.partnerId === SECOND)?.status).toBe("waiting");
    const direct = await quotePartnerRequest(THIRD, { species: "tongkol", kg: 30, grade: "A" });
    expect(direct.request.fulfilledKg).toBe(0);
    const matched = await Promise.all([matchPartnerWaitlist(), matchPartnerWaitlist()]);
    expect(matched.flat()).toHaveLength(0);
    expect((await requestRows()).filter((row) => row.status === "hold")).toHaveLength(1);
    expect((await sumCommittedKgByBatch(getDb(), [batch!.id])).get(batch!.id)).toBe(30);
  });

  test("sebagian stok ditawarkan, AMBIL dan YA menyisakan antrean", async () => {
    await joinPartnerWaitlist(FIRST, { species: "tongkol", kg: 30, grade: "A" });
    const [batch] = await confirmBatches([{ species: "tongkol", kg: 10, grade: "A", ice: "aman" }]);
    let request = (await requestRows()).find((row) => row.source === "waitlist_partial");
    expect(request?.status).toBe("quoted");
    expect(request?.fulfilledKg).toBe(10);
    expect((await sumCommittedKgByBatch(getDb(), [batch!.id])).get(batch!.id)).toBe(10);
    const partialNews = (await rows()).find((row) =>
      row.dedupeKey.startsWith("waitlist-partial-mitra:"),
    );
    expect(partialNews?.text).toContain("baru bisa saya penuhi 10 kg dari 30 kg");
    expect(partialNews?.text).toContain("sisa 20 kg tetap saya carikan");

    const held = await holdActivePartnerRequest(FIRST);
    expect(held.status).toBe("hold");
    request = (await requestRows())[0];
    const decided = await decidePartnerRequest(request!.id, "accept");
    expect(decided.status).toBe("approved");
    let queue = await waitlistRows();
    expect(queue[0]?.status).toBe("waiting");
    expect(queue[0]?.remainingKg).toBe(20);
    expect((await listDeals())[0]?.receivable).toBe(300000);

    await confirmBatches([{ species: "tongkol", kg: 20, grade: "A", ice: "aman" }]);
    queue = await waitlistRows();
    expect(queue[0]?.status).toBe("matched");
    const second = (await requestRows()).find((row) => row.source === "waitlist_full");
    expect(second?.fulfilledKg).toBe(20);
    await decidePartnerRequest(second!.id, "accept");
    queue = await waitlistRows();
    expect(queue[0]?.status).toBe("fulfilled");
    expect(await listDeals()).toHaveLength(2);
  });

  test("mitra diam pada tawaran sebagian lanjut ke antrean berikutnya", async () => {
    await joinPartnerWaitlist(FIRST, { species: "tongkol", kg: 30, grade: "A" });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await joinPartnerWaitlist(SECOND, { species: "tongkol", kg: 30, grade: "A" });
    await confirmBatches([{ species: "tongkol", kg: 10, grade: "A", ice: "aman" }]);
    let queue = await waitlistRows();
    expect(queue.find((row) => row.partnerId === FIRST)?.status).toBe("matched");
    const expired = await expirePartnerRequests(new Date(Date.now() + 16 * 60_000));
    expect(expired).toHaveLength(1);
    queue = await waitlistRows();
    expect(queue.find((row) => row.partnerId === FIRST)?.status).toBe("waiting");
    expect(queue.find((row) => row.partnerId === SECOND)?.status).toBe("matched");
    const secondOffer = (await requestRows()).find(
      (row) => row.partnerId === SECOND && row.status === "quoted",
    );
    expect(secondOffer?.fulfilledKg).toBe(10);
    // Stok yang sama tidak ditawarkan berulang ke mitra pertama.
    await expirePartnerRequests(new Date(Date.now() + 32 * 60_000));
    queue = await waitlistRows();
    expect(queue.every((row) => row.status === "waiting")).toBe(true);
    expect((await requestRows()).filter((row) => row.status === "quoted")).toHaveLength(0);
  });

  test("tolak tawaran antrean dan batal antre melepas stok ke berikutnya", async () => {
    await joinPartnerWaitlist(FIRST, { species: "tongkol", kg: 30, grade: "A" });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await joinPartnerWaitlist(SECOND, { species: "tongkol", kg: 30, grade: "A" });
    await confirmBatches([{ species: "tongkol", kg: 30, grade: "A", ice: "aman" }]);
    const tolak = await handleWhatsAppMessage({
      waMessageId: msgId("tolak-antrean"),
      fromPhone: MITRA_PHONE,
      text: "TOLAK ANTREAN",
    });
    expect(tolak.status).toBe("handled");
    let queue = await waitlistRows();
    expect(queue.find((row) => row.partnerId === FIRST)?.status).toBe("cancelled");
    expect(queue.find((row) => row.partnerId === SECOND)?.status).toBe("matched");

    const cancelled = await cancelPartnerWaitlist(SECOND);
    expect(cancelled.waitlist?.status).toBe("cancelled");
    queue = await waitlistRows();
    expect(queue.every((row) => row.status === "cancelled")).toBe(true);
    const direct = await quotePartnerRequest(THIRD, { species: "tongkol", kg: 30, grade: "A" });
    expect(direct.request.fulfilledKg).toBe(30);
  });

  test("offer ditolak dan kedaluwarsa memicu pencocokan antrean", async () => {
    const [batch] = await confirmBatches([{ species: "tongkol", kg: 30, grade: "A", ice: "aman" }]);
    const plan = await planAllocation([batch!.id]);
    await approveAllocation(plan.id);
    const offer = (await listOffers()).find((row) => row.status === "sent");
    expect(offer).toBeDefined();
    await joinPartnerWaitlist(FIRST, { species: "tongkol", kg: 10, grade: "A" });
    expect((await waitlistRows())[0]?.status).toBe("waiting");
    const outcome = await respondOffer(offer!.id, { action: "reject" });
    expect(outcome.status).toBe("rejected");
    expect((await waitlistRows())[0]?.status).toBe("matched");
    expect((await requestRows()).some((row) => row.source === "waitlist_full")).toBe(true);

    await resetTestDb({ resetRate: true, reseedPartners: true });
    await setPartnerPhone(getDb(), FIRST, MITRA_PHONE);
    const [batch2] = await confirmBatches([
      { species: "tongkol", kg: 30, grade: "A", ice: "aman" },
    ]);
    const plan2 = await planAllocation([batch2!.id]);
    await approveAllocation(plan2.id);
    await joinPartnerWaitlist(FIRST, { species: "tongkol", kg: 10, grade: "A" });
    await getDb()
      .update(offers)
      .set({ deadlineAt: new Date(Date.now() - 60_000) })
      .where(eq(offers.status, "sent"));
    await expireOffers(new Date());
    expect((await waitlistRows())[0]?.status).toBe("matched");
  });

  test("kapasitas penuh, plafon harga, dan harga bawah batas diperiksa saat cocok", async () => {
    await joinPartnerWaitlist(FIRST, {
      species: "tongkol",
      kg: 80,
      grade: "A",
      maxPricePerKg: 25000,
    });
    await confirmBatches([{ species: "tongkol", kg: 80, grade: "A", ice: "aman" }]);
    // Harga quote 30.000 di atas plafon 25.000: tidak ditahan diam-diam.
    expect((await waitlistRows())[0]?.status).toBe("waiting");
    expect(await requestRows()).toHaveLength(0);
    await joinPartnerWaitlist(FIRST, {
      species: "tongkol",
      kg: 80,
      grade: "A",
      maxPricePerKg: 32000,
    });
    // Kapasitas Resto Bahari 60 kg: tawaran sebagian dibatasi kapasitas.
    const partial = (await requestRows()).find((row) => row.source === "waitlist_partial");
    expect(partial?.fulfilledKg).toBe(60);

    await resetTestDb({ resetRate: true, reseedPartners: true });
    await joinPartnerWaitlist(FIRST, {
      species: "tongkol",
      kg: 30,
      grade: "A",
      proposedPricePerKg: 20000,
    });
    await confirmBatches([{ species: "tongkol", kg: 30, grade: "A", ice: "aman" }]);
    const held = (await requestRows()).find((row) => row.source === "waitlist_full");
    expect(held?.belowFloor).toBe(true);
    expect(held?.pricePerKg).toBe(20000);
    expect(await listDeals()).toHaveLength(0);
    const decision = (await rows()).find((row) => row.dedupeKey.startsWith("request-decide:"));
    expect(decision?.text).toContain("di bawah kisaran");
    expect(decision?.text).not.toContain("27.300");
    const mitraNews = (await rows()).filter((row) => row.partnerId === FIRST);
    expect(mitraNews.every((row) => !row.text.includes("27.300"))).toBe(true);
    await decidePartnerRequest(held!.id, "reject");
    expect((await waitlistRows())[0]?.status).toBe("waiting");
  });

  test("antrean kedaluwarsa akhir hari dan batal lewat chat", async () => {
    await joinPartnerWaitlist(FIRST, { species: "tongkol", kg: 30, grade: "A" });
    const batal = await handleWhatsAppMessage({
      waMessageId: msgId("batal-antre"),
      fromPhone: MITRA_PHONE,
      text: "batal antre",
    });
    expect(batal.status).toBe("handled");
    expect((await waitlistRows())[0]?.status).toBe("cancelled");

    await joinPartnerWaitlist(FIRST, { species: "cakalang", kg: 20, grade: "A" });
    const tomorrow = new Date(Date.now() + 36 * 60 * 60_000);
    const expired = await expirePartnerWaitlist(tomorrow);
    expect(expired).toHaveLength(1);
    const queue = await waitlistRows();
    expect(queue.find((row) => row.species === "cakalang")?.status).toBe("expired");
    const news = (await rows()).find((row) => row.dedupeKey.startsWith("waitlist-expired-mitra:"));
    expect(news?.text).toContain("sudah berakhir");
    expect(news?.text).not.toContain("**");
  });

  test("typo spesies saat stok kosong tetap masuk antrean dengan nama baku", async () => {
    const joined = await joinPartnerWaitlist(FIRST, { species: "tongklo", kg: 20, grade: "A" });
    expect(joined.waitlist?.species).toBe("tongkol");
    expect(joined.waitlist?.status).toBe("waiting");
  });
});
