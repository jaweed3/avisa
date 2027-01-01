import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { getDb, pingDb } from "../src/db/client";
import { sumCommittedKgByBatch } from "../src/db/repo/allocations";
import { setPartnerPhone } from "../src/db/repo/partners";
import { allocations, batches, outbox, partnerRequests, waPendingActions } from "../src/db/schema";
import { confirmBatches } from "../src/modules/allocation/service";
import { listDeals } from "../src/modules/deals/service";
import {
  expirePartnerRequests,
  holdActivePartnerRequest,
  quotePartnerRequest,
} from "../src/modules/requests/service";
import { handleWhatsAppMessage } from "../src/modules/wa/inbound";
import { resetTestDb } from "./helpers/db";

const dbUp = await pingDb();
const PARTNER = "partner-resto-bahari";
const OTHER = "partner-resto-layar";
const MITRA_PHONE = "6281200001111";
const PELELANG_PHONE = "6281200002222";
const originalPelelangPhone = process.env.WA_PELELANG_PHONE;
let seq = 0;
const msgId = (label: string) => `request-${label}-${++seq}`;

async function rows() {
  return getDb().select().from(outbox);
}

describe.skipIf(!dbUp)("permintaan ikan mitra", () => {
  beforeEach(async () => {
    await resetTestDb({ resetRate: true, reseedPartners: true });
    process.env.WA_PELELANG_PHONE = PELELANG_PHONE;
    await setPartnerPhone(getDb(), PARTNER, MITRA_PHONE);
  });
  afterEach(async () => {
    await setPartnerPhone(getDb(), PARTNER, null);
    if (originalPelelangPhone === undefined) delete process.env.WA_PELELANG_PHONE;
    else process.env.WA_PELELANG_PHONE = originalPelelangPhone;
  });

  test("quote typo, AMBIL tahan stok, mitra tidak bisa memutuskan, LPI YA kunci deal", async () => {
    const [batch] = await confirmBatches([{ species: "tongkol", kg: 50, grade: "A", ice: "aman" }]);
    const quote = await quotePartnerRequest(PARTNER, { species: "tongol", kg: 30, grade: "A" });
    expect(quote.request.species).toBe("tongkol");
    expect(quote.request.fulfilledKg).toBe(30);
    expect(quote.request.pricePerKg).toBe(30000);
    expect(quote.request.subtotal).toBe(900000);
    expect(quote.message).toContain("balas *AMBIL*");
    expect(quote.message).toContain("tahan jatahnya 15 menit");
    expect(quote.message).not.toContain("50 kg");
    expect(quote.message).not.toContain("27.300");
    expect(quote.message).not.toContain("Resto Layar");
    expect(quote.message).not.toContain("**");

    const ambil = await handleWhatsAppMessage({
      waMessageId: msgId("ambil"),
      fromPhone: MITRA_PHONE,
      text: "AMBIL",
    });
    expect(ambil.status).toBe("handled");
    expect(await listDeals()).toHaveLength(0);
    expect((await sumCommittedKgByBatch(getDb(), [batch!.id])).get(batch!.id)).toBe(30);

    const again = await holdActivePartnerRequest(PARTNER);
    expect(again.status).toBe("already_hold");
    let outboxRows = await rows();
    expect(outboxRows.filter((r) => r.dedupeKey.startsWith("request-decide:"))).toHaveLength(1);
    expect(outboxRows.filter((r) => r.dedupeKey.startsWith("request-hold-mitra:"))).toHaveLength(1);
    const decision = outboxRows.find((r) => r.dedupeKey.startsWith("request-decide:"));
    expect(decision?.partnerId).toBe("pelelang");
    expect(decision?.text).toContain("Resto Bahari meminta tongkol grade A 30 kg");
    expect(decision?.text).toContain("subtotalnya *Rp900.000*");
    expect(decision?.text).toContain("Balas YA");

    const mitraYa = await handleWhatsAppMessage(
      { waMessageId: msgId("mitra-ya"), fromPhone: MITRA_PHONE, text: "YA" },
      { agentRunner: (async () => ({ text: "Siap Pak/Bu." })) as never },
    );
    expect(mitraYa.status).toBe("handled");
    expect(await listDeals()).toHaveLength(0);

    const lpiYa = await handleWhatsAppMessage(
      { waMessageId: msgId("lpi-ya"), fromPhone: PELELANG_PHONE, text: "YA" },
      { agentRunner: (async () => ({ text: "tidak boleh dipanggil" })) as never },
    );
    expect(lpiYa.status).toBe("handled");
    const deals = await listDeals();
    expect(deals).toHaveLength(1);
    expect(deals[0]?.kg).toBe(30);
    expect(deals[0]?.pricePerKg).toBe(30000);
    expect(deals[0]?.receivable).toBe(900000);
    outboxRows = await rows();
    const mitraConfirm = outboxRows.filter((r) =>
      r.dedupeKey.startsWith("request-approved-mitra:"),
    );
    expect(mitraConfirm).toHaveLength(1);
    expect(mitraConfirm[0]?.text).toContain("Alhamdulillah Pak/Bu, pelelangnya setuju");
    expect(mitraConfirm[0]?.text).toContain("subtotalnya *Rp900.000*");
    expect(mitraConfirm[0]?.text).not.toContain("27.300");
    expect(mitraConfirm[0]?.text).not.toContain("Resto Layar");
    const pendings = await getDb()
      .select()
      .from(waPendingActions)
      .where(eq(waPendingActions.kind, "request.decide"));
    expect(pendings[0]?.status).toBe("consumed");
    const allocationRows = await getDb().select().from(allocations);
    expect(allocationRows).toHaveLength(1);
    expect(allocationRows[0]?.status).toBe("approved");
    expect(allocationRows[0]?.approvedAt).not.toBeNull();
  });

  test("AMBIL ambigu bila dua quote aktif, tidak menahan stok", async () => {
    const [tongkol, cakalang] = await confirmBatches([
      { species: "tongkol", kg: 30, grade: "A", ice: "aman" },
      { species: "cakalang", kg: 20, grade: "A", ice: "aman" },
    ]);
    await quotePartnerRequest(PARTNER, { species: "tongkol", kg: 10, grade: "A" });
    await quotePartnerRequest(PARTNER, { species: "cakalang", kg: 10, grade: "A" });
    const result = await holdActivePartnerRequest(PARTNER);
    expect(result.status).toBe("ambiguous");
    expect(result.message).toContain("tongkol grade A 10 kg");
    expect(result.message).toContain("cakalang grade A 10 kg");
    expect((await sumCommittedKgByBatch(getDb(), [tongkol!.id])).get(tongkol!.id) ?? 0).toBe(0);
    expect((await sumCommittedKgByBatch(getDb(), [cakalang!.id])).get(cakalang!.id) ?? 0).toBe(0);
    expect(await listDeals()).toHaveLength(0);
  });

  test("dua mitra berebut stok terakhir: hanya satu tahanan menang", async () => {
    const [batch] = await confirmBatches([{ species: "tongkol", kg: 30, grade: "A", ice: "aman" }]);
    await quotePartnerRequest(PARTNER, { species: "tongkol", kg: 30, grade: "A" });
    await quotePartnerRequest(OTHER, { species: "tongkol", kg: 30, grade: "A" });
    const results = await Promise.all([
      holdActivePartnerRequest(PARTNER),
      holdActivePartnerRequest(OTHER),
    ]);
    expect(results.filter((r) => r.status === "hold")).toHaveLength(1);
    expect(results.filter((r) => r.status === "insufficient")).toHaveLength(1);
    expect((await sumCommittedKgByBatch(getDb(), [batch!.id])).get(batch!.id)).toBe(30);
    expect(await listDeals()).toHaveLength(0);
  });

  test("kapasitas membatasi quote dan batch terikat mitra lain tidak ditawarkan", async () => {
    await confirmBatches([
      { species: "tongkol", kg: 100, grade: "A", ice: "aman" },
      {
        species: "kakap",
        kg: 40,
        grade: "A",
        ice: "aman",
        boundPartnerId: OTHER,
        boundReason: "langganan",
      },
    ]);
    const big = await quotePartnerRequest(PARTNER, { species: "tongkol", kg: 80, grade: "A" });
    expect(big.request.fulfilledKg).toBe(60);
    expect(big.message).toContain("yang bisa saya penuhi sekarang 60 kg");
    const bound = await quotePartnerRequest(PARTNER, { species: "kakap", kg: 20, grade: "A" });
    expect(bound.request.fulfilledKg).toBe(0);
    expect(bound.message).toContain("sedang kosong");
    expect(bound.message).not.toContain("Resto Layar");
  });

  test("stok kurang menyebut kilo nyata dan alternatif tanpa total stok", async () => {
    await confirmBatches([
      { species: "tongkol", kg: 10, grade: "A", ice: "aman" },
      { species: "cakalang", kg: 20, grade: "A", ice: "aman" },
    ]);
    const quote = await quotePartnerRequest(PARTNER, { species: "tongkol", kg: 30, grade: "A" });
    expect(quote.request.fulfilledKg).toBe(10);
    expect(quote.alternatives[0]?.species).toBe("cakalang");
    expect(quote.message).toContain("yang bisa saya penuhi sekarang 10 kg");
    expect(quote.message).toContain("Alternatifnya ada cakalang grade A 20 kg");
  });

  test("harga usulan di bawah batas naik ke LPI, TIDAK melepas tahanan", async () => {
    await confirmBatches([{ species: "tongkol", kg: 30, grade: "A", ice: "aman" }]);
    const quote = await quotePartnerRequest(PARTNER, {
      species: "tongkol",
      kg: 30,
      grade: "A",
      proposedPricePerKg: 20000,
    });
    expect(quote.request.belowFloor).toBe(true);
    expect(quote.message).toContain("belum saya setujui sendiri");
    expect(quote.message).not.toContain("27.300");
    const held = await holdActivePartnerRequest(PARTNER);
    expect(held.status).toBe("hold");
    expect(await listDeals()).toHaveLength(0);
    const decision = (await rows()).find((r) => r.dedupeKey.startsWith("request-decide:"));
    expect(decision?.text).toContain("di bawah kisaran yang biasa saya setujui sendiri");
    expect(decision?.text).not.toContain("27.300");

    const tidak = await handleWhatsAppMessage(
      { waMessageId: msgId("lpi-tidak"), fromPhone: PELELANG_PHONE, text: "TIDAK" },
      { agentRunner: (async () => ({ text: "tidak boleh dipanggil" })) as never },
    );
    expect(tidak.status).toBe("handled");
    expect(await listDeals()).toHaveLength(0);
    const [request] = await getDb().select().from(partnerRequests);
    expect(request?.status).toBe("rejected");
    const mitraNews = (await rows()).find((r) => r.dedupeKey.startsWith("request-reject-mitra:"));
    expect(mitraNews?.text).toContain("belum bisa kami penuhi");
    expect(mitraNews?.text).not.toContain("27.300");
    const requote = await quotePartnerRequest(PARTNER, { species: "tongkol", kg: 30, grade: "A" });
    expect(requote.request.fulfilledKg).toBe(30);
  });

  test("tahanan kedaluwarsa dilepas dan YA sesudahnya tidak mengeksekusi", async () => {
    await confirmBatches([{ species: "tongkol", kg: 30, grade: "A", ice: "aman" }]);
    await quotePartnerRequest(PARTNER, { species: "tongkol", kg: 30, grade: "A" });
    const held = await holdActivePartnerRequest(PARTNER);
    expect(held.status).toBe("hold");
    const expired = await expirePartnerRequests(new Date(Date.now() + 16 * 60_000));
    expect(expired).toHaveLength(1);
    const [request] = await getDb().select().from(partnerRequests);
    expect(request?.status).toBe("expired");
    const outboxRows = await rows();
    expect(outboxRows.filter((r) => r.dedupeKey.startsWith("request-expired-mitra:"))).toHaveLength(
      1,
    );
    expect(
      outboxRows.filter((r) => r.dedupeKey.startsWith("request-expired-pelelang:")),
    ).toHaveLength(1);

    await handleWhatsAppMessage(
      { waMessageId: msgId("lpi-ya-late"), fromPhone: PELELANG_PHONE, text: "YA" },
      { agentRunner: (async () => ({ text: "Siap Pak/Bu." })) as never },
    );
    expect(await listDeals()).toHaveLength(0);
    const requote = await quotePartnerRequest(OTHER, { species: "tongkol", kg: 30, grade: "A" });
    expect(requote.request.fulfilledKg).toBe(30);
  });

  test("quote ulang tidak mengembalikan angka lama sesudah stok tertahan mitra lain", async () => {
    await confirmBatches([{ species: "tongkol", kg: 30, grade: "A", ice: "aman" }]);
    const first = await quotePartnerRequest(PARTNER, { species: "tongkol", kg: 30, grade: "A" });
    expect(first.request.fulfilledKg).toBe(30);
    await quotePartnerRequest(OTHER, { species: "tongkol", kg: 30, grade: "A" });
    await holdActivePartnerRequest(OTHER);
    const again = await quotePartnerRequest(PARTNER, { species: "tongkol", kg: 30, grade: "A" });
    expect(again.request.fulfilledKg).toBe(0);
    expect(again.message).toContain("sedang kosong");
    expect(again.message).not.toContain("balas *AMBIL*");
  });

  test("batch kemarin yang masih segar tetap bisa di-quote sesudah tengah malam", async () => {
    const [batch] = await confirmBatches([{ species: "tongkol", kg: 30, grade: "A", ice: "aman" }]);
    await getDb()
      .update(batches)
      .set({ landedAt: new Date(Date.now() - 2 * 60 * 60_000) })
      .where(eq(batches.id, batch!.id));
    const quote = await quotePartnerRequest(PARTNER, { species: "tongkol", kg: 10, grade: "A" });
    expect(quote.request.fulfilledKg).toBe(10);
  });
});
