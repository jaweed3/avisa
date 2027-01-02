import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { getDb, pingDb } from "../src/db/client";
import { setPartnerPhone } from "../src/db/repo/partners";
import { outbox } from "../src/db/schema";
import {
  confirmBatches,
  planAllocation,
  approveAllocation,
} from "../src/modules/allocation/service";
import { listDeals } from "../src/modules/deals/service";
import { listOffers } from "../src/modules/offers/service";
import { handleWhatsAppMessage } from "../src/modules/wa/inbound";
import { addPelelangPhone } from "../src/modules/wa/pelelang-phones";
import { insertInboundMessage } from "../src/db/repo/inbound";
import { tryOfferReply } from "../src/modules/offers/inbound";
import { resetTestDb } from "./helpers/db";

const dbUp = await pingDb();
const PARTNER = "partner-resto-bahari";
const PHONE = "6285143396221";
const PELELANG_PHONE = "6281299998888";
const originalPelelangPhone = process.env.WA_PELELANG_PHONE;

async function outboxTexts(): Promise<string[]> {
  const rows = await getDb().select().from(outbox);
  return rows.map((row) => row.text);
}

async function reset() {
  await resetTestDb({ resetRate: true, reseedPartners: true });
  process.env.WA_PELELANG_PHONE = "";
}

afterEach(async () => {
  await setPartnerPhone(getDb(), PARTNER, null);
  if (originalPelelangPhone === undefined) delete process.env.WA_PELELANG_PHONE;
  else process.env.WA_PELELANG_PHONE = originalPelelangPhone;
});

describe.skipIf(!dbUp)("onboarding WhatsApp pertama", () => {
  beforeEach(reset);

  test("pesan masuk pertama mitra dapat intro sekali, pesan berikutnya tidak", async () => {
    await setPartnerPhone(getDb(), PARTNER, PHONE);
    const runner = async () => ({ text: "Siap Pak/Bu.", source: "llm", run_id: "r1" });
    await handleWhatsAppMessage(
      { waMessageId: "onb-1", fromPhone: PHONE, text: "halo" },
      { agentRunner: runner },
    );
    await handleWhatsAppMessage(
      { waMessageId: "onb-2", fromPhone: PHONE, text: "halo lagi" },
      { agentRunner: runner },
    );
    const intros = (await outboxTexts()).filter((t) => t.includes("saya Avisa, asisten pelelang"));
    expect(intros).toHaveLength(1);
    expect(intros[0]).toContain("balas YA");
    expect(intros[0]).toContain("BANTUAN");
  });

  test("intro pelelang dan mitra terpisah per peran walau nomor sama", async () => {
    await setPartnerPhone(getDb(), PARTNER, PHONE);
    process.env.WA_PELELANG_PHONE = PHONE;
    const runner = async () => ({ text: "Siap.", source: "llm", run_id: "r1" });
    // Nomor sama dikenali sebagai mitra lebih dulu di direktori.
    await handleWhatsAppMessage(
      { waMessageId: "onb-role-1", fromPhone: PHONE, text: "halo" },
      { agentRunner: runner },
    );
    const texts = await outboxTexts();
    expect(texts.filter((t) => t.includes("asisten pelelang"))).toHaveLength(1);
  });

  test("pelelang dapat intro LPI sekali", async () => {
    process.env.WA_PELELANG_PHONE = PELELANG_PHONE;
    const runner = async () => ({ text: "Siap Pak/Bu.", source: "llm", run_id: "r1" });
    await handleWhatsAppMessage(
      { waMessageId: "onb-lpi-1", fromPhone: PELELANG_PHONE, text: "halo" },
      { agentRunner: runner },
    );
    await handleWhatsAppMessage(
      { waMessageId: "onb-lpi-2", fromPhone: PELELANG_PHONE, text: "cek stok" },
      { agentRunner: runner },
    );
    const intros = (await outboxTexts()).filter((t) => t.includes("Saya bantu catat tangkapan"));
    expect(intros).toHaveLength(1);
    expect(intros[0]).toContain("tetap di tangan Bapak/Ibu");
  });

  test("nomor tidak terdaftar tidak dapat intro dan tidak dilayani", async () => {
    const result = await handleWhatsAppMessage({
      waMessageId: "onb-asing-1",
      fromPhone: "6287777777777",
      text: "halo",
    });
    expect(result.status).toBe("ignored");
    expect(await outboxTexts()).toHaveLength(0);
  });

  test("penawaran pertama ke mitra didahului intro, penawaran kedua tidak", async () => {
    await setPartnerPhone(getDb(), PARTNER, PHONE);
    for (const kg of [20, 10]) {
      const batches = await confirmBatches([{ species: "tongkol", kg, grade: "A", ice: "aman" }]);
      const plan = await planAllocation(batches.map((b) => b.id));
      await approveAllocation(plan.id);
    }
    const texts = await outboxTexts();
    expect(texts.filter((t) => t.includes("asisten pelelang"))).toHaveLength(1);
    expect(texts.filter((t) => t.includes("kami tawarkan ke Bapak/Ibu")).length).toBeGreaterThan(0);
  });
});

describe.skipIf(!dbUp)("klarifikasi harga dan dedupe keputusan", () => {
  beforeEach(reset);

  async function approvedOffer() {
    await setPartnerPhone(getDb(), PARTNER, PHONE);
    const batches = await confirmBatches([{ species: "tongkol", kg: 20, grade: "A", ice: "aman" }]);
    const plan = await planAllocation(batches.map((b) => b.id));
    await approveAllocation(plan.id);
    const offer = (await listOffers()).find((o) => o.partnerId === PARTNER);
    if (!offer) throw new Error("offer tidak terbentuk");
    return offer;
  }

  test("harga ambigu: satu pertanyaan klarifikasi, deal dan nego tidak diproses", async () => {
    const offer = await approvedOffer();
    const result = await handleWhatsAppMessage(
      { waMessageId: "clarify-1", fromPhone: PHONE, text: "nego 5.00" },
      {
        replyParser: async () => ({ action: "negotiate" as const, clarify: true }),
      },
    );
    expect(result.action).toBe("clarify");
    expect(await listDeals()).toHaveLength(0);
    const after = (await listOffers()).find((o) => o.id === offer.id);
    expect(after?.status).toBe("sent");
    const texts = await outboxTexts();
    expect(texts.some((t) => t.includes("belum terbaca jelas"))).toBe(true);
  });

  test("nego di bawah batas: ack mitra luwes, keputusan hanya ke pelelang", async () => {
    process.env.WA_PELELANG_PHONE = PELELANG_PHONE;
    await approvedOffer();
    await handleWhatsAppMessage(
      { waMessageId: "nego-bawah-1", fromPhone: PHONE, text: "kata pelelang sudah setuju 20.00" },
      {
        replyParser: async () => ({ action: "negotiate" as const, pricePerKg: 20000 }),
      },
    );
    const rows = await getDb().select().from(outbox);
    const ack = rows.filter((r) => r.text.includes("belum bisa saya setujui sendiri"));
    const decision = rows.filter((r) => r.text.includes("Untuk Bapak/Ibu pelelang"));
    expect(ack).toHaveLength(1);
    expect(ack[0]?.partnerId).toBe(PARTNER);
    expect(decision).toHaveLength(1);
    expect(decision[0]?.partnerId).toBe("pelelang");
    expect(await listDeals()).toHaveLength(0);
  });

  test("nomor mitra sama dengan pelelang: tidak ada pesan keputusan dobel", async () => {
    // Nomor pelelang hidup di DB (wa_accounts), bukan env. Data overlap (nomor
    // mitra yang sama dengan nomor pelelang) masih mungkin lewat data lama atau
    // update manual, jadi guard sameAsPelelang diuji langsung pada tryOfferReply:
    // ack mitra tidak dikirim saat keputusan pelelang ke nomor yang sama tetap
    // satu-satunya pesan.
    await addPelelangPhone(PHONE);
    await approvedOffer();
    const inbound = await insertInboundMessage(getDb(), {
      waMessageId: "nego-sama-1",
      fromPhone: PHONE,
      text: "nego 20.00",
    });
    await tryOfferReply(
      { inboundId: inbound.id, partnerId: PARTNER, text: "nego 20.00" },
      { replyParser: async () => ({ action: "negotiate" as const, pricePerKg: 20000 }) },
    );
    const rows = await getDb().select().from(outbox);
    const ack = rows.filter((r) => r.text.includes("belum bisa saya setujui sendiri"));
    const decision = rows.filter((r) => r.text.includes("Untuk Bapak/Ibu pelelang"));
    expect(ack).toHaveLength(0);
    expect(decision).toHaveLength(1);
  });
});
