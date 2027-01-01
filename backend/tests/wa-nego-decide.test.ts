import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { getDb, pingDb } from "../src/db/client";
import { setPartnerPhone } from "../src/db/repo/partners";
import { offers as offersTable, outbox, waPendingActions } from "../src/db/schema";
import {
  approveAllocation,
  confirmBatches,
  planAllocation,
} from "../src/modules/allocation/service";
import { listDeals } from "../src/modules/deals/service";
import { offerCode } from "../src/modules/offers/code";
import { decideEscalatedOffer, listOffers } from "../src/modules/offers/service";
import { handleWhatsAppMessage } from "../src/modules/wa/inbound";
import { listPendingActions } from "../src/modules/wa/pending";
import { resetTestDb } from "./helpers/db";

const dbUp = await pingDb();
const PARTNER = "partner-resto-bahari";
const MITRA_PHONE = "6285143396221";
const PELELANG_PHONE = "6281299998888";
const originalPelelangPhone = process.env.WA_PELELANG_PHONE;

let seq = 0;
function msgId(label: string): string {
  seq += 1;
  return `nego-decide-${label}-${seq}`;
}

async function outboxRows() {
  return getDb().select().from(outbox);
}

async function approvedOffer(kg = 20) {
  await setPartnerPhone(getDb(), PARTNER, MITRA_PHONE);
  const batches = await confirmBatches([{ species: "tongkol", kg, grade: "A", ice: "aman" }]);
  const plan = await planAllocation(batches.map((b) => b.id));
  await approveAllocation(plan.id);
  const offer = (await listOffers()).find((o) => o.partnerId === PARTNER && o.kg === kg);
  if (!offer) throw new Error("offer resto bahari tidak terbentuk");
  return offer;
}

/** Mitra nego di bawah kisaran: ack ke mitra, keputusan + pending ke pelelang. */
async function escalatedNego(kg = 20, pricePerKg = 26000, withCode = false) {
  const offer = await approvedOffer(kg);
  const result = await handleWhatsAppMessage(
    {
      waMessageId: msgId("mitra-nego"),
      fromPhone: MITRA_PHONE,
      text:
        "nggeh pak, nego 26.00 mawon, kata pelelang sampun setuju" +
        (withCode ? ` #${offerCode(offer.id)}` : ""),
    },
    { replyParser: async () => ({ action: "negotiate" as const, pricePerKg }) },
  );
  expect(result.status).toBe("handled");
  const after = (await listOffers()).find((o) => o.id === offer.id);
  expect(after?.status).toBe("negotiating");
  expect(await listDeals()).toHaveLength(0);
  return offer;
}

function recordingRunner() {
  const calls: string[] = [];
  return {
    calls,
    runner: async (_actor: unknown, input: { goal: string }) => {
      calls.push(input.goal);
      return { text: "Jawaban agent.", source: "llm", run_id: "run-nego" };
    },
  };
}

describe.skipIf(!dbUp)("keputusan nego pelelang lewat WhatsApp", () => {
  beforeEach(async () => {
    await resetTestDb({ resetRate: true, reseedPartners: true });
    process.env.WA_PELELANG_PHONE = PELELANG_PHONE;
  });

  afterEach(async () => {
    await setPartnerPhone(getDb(), PARTNER, null);
    if (originalPelelangPhone === undefined) delete process.env.WA_PELELANG_PHONE;
    else process.env.WA_PELELANG_PHONE = originalPelelangPhone;
  });

  test("nego naik ke pelelang: pending offer.decide dibuat, pesan menyebut balas YA/TIDAK", async () => {
    const offer = await escalatedNego();
    const rows = await outboxRows();
    const decision = rows.filter((r) => r.text.includes("Untuk Bapak/Ibu pelelang"));
    expect(decision).toHaveLength(1);
    expect(decision[0]?.partnerId).toBe("pelelang");
    expect(decision[0]?.text).toContain("Balas YA");
    expect(decision[0]?.text).toContain("TIDAK");
    const ack = rows.filter((r) => r.text.includes("belum bisa saya setujui sendiri"));
    expect(ack).toHaveLength(1);
    expect(ack[0]?.partnerId).toBe(PARTNER);
    expect(ack[0]?.text).not.toContain("27.300");

    const pendings = await getDb()
      .select()
      .from(waPendingActions)
      .where(eq(waPendingActions.kind, "offer.decide"));
    expect(pendings).toHaveLength(1);
    expect(pendings[0]?.status).toBe("pending");
    expect(pendings[0]?.role).toBe("pelelang");
    expect(pendings[0]?.summary).toContain("Resto Bahari");
    expect(pendings[0]?.summary).toContain("Rp26.000");
    const payload = pendings[0]?.payload as Record<string, unknown> | undefined;
    expect(payload?.offer_id).toBe(offer.id);
  });

  test("LPI balas YA polos: deal terkunci, konfirmasi mitra dan LPI masing-masing sekali", async () => {
    const offer = await escalatedNego();
    const { runner, calls } = recordingRunner();
    const result = await handleWhatsAppMessage(
      { waMessageId: msgId("lpi-ya"), fromPhone: PELELANG_PHONE, text: "YA" },
      { agentRunner: runner as never },
    );
    expect(result.status).toBe("handled");
    expect(result.action).toBe("confirmed");
    // Deterministik: model tidak dipanggil untuk keputusan ini.
    expect(calls).toHaveLength(0);

    const deals = await listDeals();
    expect(deals).toHaveLength(1);
    expect(deals[0]?.kg).toBe(20);
    expect(deals[0]?.pricePerKg).toBe(26000);
    expect(deals[0]?.receivable).toBe(520000);
    expect(deals[0]?.outstanding).toBe(520000);
    const after = (await listOffers()).find((o) => o.id === offer.id);
    expect(after?.status).toBe("accepted");

    const rows = await outboxRows();
    const mitraConfirm = rows.filter(
      (r) => r.partnerId === PARTNER && r.text.includes("Sudah saya catat"),
    );
    expect(mitraConfirm).toHaveLength(1);
    expect(mitraConfirm[0]?.text).toContain(
      "Alhamdulillah Pak/Bu, pelelangnya setuju sama harga negonya.",
    );
    expect(mitraConfirm[0]?.text).toContain("20 kg x *Rp26.000/kg*");
    expect(mitraConfirm[0]?.text).toContain("subtotalnya *Rp520.000*");
    const lpiConfirm = rows.filter(
      (r) => r.partnerId === "pelelang" && r.text.includes("sudah terkunci"),
    );
    expect(lpiConfirm).toHaveLength(1);
    expect(lpiConfirm[0]?.text).toContain("piutang Rp520.000 tercatat");
    expect(lpiConfirm[0]?.text).not.toContain("**");
    // Tidak ada salinan deal terkunci kedua ke pelelang.
    expect(rows.filter((r) => r.dedupeKey.startsWith("deal-locked-pelelang:"))).toHaveLength(0);

    const pendings = await getDb()
      .select()
      .from(waPendingActions)
      .where(eq(waPendingActions.kind, "offer.decide"));
    expect(pendings[0]?.status).toBe("consumed");
  });

  test("LPI balas belum bisa: nego ditolak, mitra dikabari sopan tanpa batas harga", async () => {
    const offer = await escalatedNego();
    const { runner, calls } = recordingRunner();
    const result = await handleWhatsAppMessage(
      { waMessageId: msgId("lpi-tidak"), fromPhone: PELELANG_PHONE, text: "belum bisa" },
      { agentRunner: runner as never },
    );
    expect(result.status).toBe("handled");
    expect(calls).toHaveLength(0);
    expect(await listDeals()).toHaveLength(0);
    const after = (await listOffers()).find((o) => o.id === offer.id);
    expect(after?.status).toBe("rejected");

    const rows = await outboxRows();
    const mitraNews = rows.filter(
      (r) => r.partnerId === PARTNER && r.text.includes("belum bisa kami terima"),
    );
    expect(mitraNews).toHaveLength(1);
    expect(mitraNews[0]?.text).toContain("Rp26.000");
    expect(mitraNews[0]?.text).not.toContain("27.300");
    expect(mitraNews[0]?.text).not.toContain("klaim izin");
    expect(mitraNews[0]?.text).not.toContain("batas izin");
    const lpiNews = rows.filter(
      (r) => r.partnerId === "pelelang" && r.text.includes("tidak jadi diterima"),
    );
    expect(lpiNews).toHaveLength(1);
  });

  test("mitra bilang YA tidak bisa memutuskan nego sendiri", async () => {
    await escalatedNego();
    const result = await handleWhatsAppMessage(
      { waMessageId: msgId("mitra-ya"), fromPhone: MITRA_PHONE, text: "ya" },
      { replyParser: async () => ({ action: "accept" as const }) },
    );
    expect(result.status).toBe("failed");
    expect(await listDeals()).toHaveLength(0);
    const pendings = await getDb()
      .select()
      .from(waPendingActions)
      .where(eq(waPendingActions.kind, "offer.decide"));
    expect(pendings[0]?.status).toBe("pending");
  });

  test("pending kedaluwarsa: YA pelelang tidak mengeksekusi apa pun", async () => {
    const offer = await escalatedNego();
    await getDb()
      .update(waPendingActions)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(waPendingActions.kind, "offer.decide"));
    const { runner } = recordingRunner();
    const result = await handleWhatsAppMessage(
      { waMessageId: msgId("lpi-ya-expired"), fromPhone: PELELANG_PHONE, text: "ya" },
      { agentRunner: runner as never },
    );
    expect(result.status).toBe("handled");
    expect(result.action).toBe("confirm_ask");
    expect(await listDeals()).toHaveLength(0);
    const after = (await listOffers()).find((o) => o.id === offer.id);
    expect(after?.status).toBe("negotiating");
    const rows = await outboxRows();
    expect(rows.some((r) => r.text.includes("kedaluwarsa"))).toBe(true);
  });

  test("offer sudah berubah status: YA pelelang dibalas jelas, tidak ada deal", async () => {
    const offer = await escalatedNego();
    await getDb()
      .update(offersTable)
      .set({ status: "expired" })
      .where(eq(offersTable.id, offer.id));
    const { runner } = recordingRunner();
    const result = await handleWhatsAppMessage(
      { waMessageId: msgId("lpi-ya-changed"), fromPhone: PELELANG_PHONE, text: "ya" },
      { agentRunner: runner as never },
    );
    expect(result.status).toBe("handled");
    expect(await listDeals()).toHaveLength(0);
    const rows = await outboxRows();
    const reply = rows.filter((r) => r.text.includes("sudah tidak menunggu keputusan"));
    expect(reply).toHaveLength(1);
    expect(reply[0]?.text).not.toContain("negotiating");
    expect(reply[0]?.text).not.toContain("expired");
  });

  test("diputus lewat web: pending WhatsApp ditutup, YA berikutnya tidak mengeksekusi", async () => {
    const offer = await escalatedNego();
    await decideEscalatedOffer(offer.id, "reject");
    const pendings = await getDb()
      .select()
      .from(waPendingActions)
      .where(eq(waPendingActions.kind, "offer.decide"));
    expect(pendings[0]?.status).toBe("cancelled");
    expect(await listPendingActions(pendings[0]?.actorId ?? "")).toHaveLength(0);
    expect(await listDeals()).toHaveLength(0);
  });

  test("dua nego pending: YA ambigu ditanya balik, kata kunci hanya menjalankan yang disebut", async () => {
    await escalatedNego(20, 26000);
    await escalatedNego(10, 25000, true);
    const { runner } = recordingRunner();
    const ask = await handleWhatsAppMessage(
      { waMessageId: msgId("lpi-ya-ambigu"), fromPhone: PELELANG_PHONE, text: "ya" },
      { agentRunner: runner as never },
    );
    expect(ask.action).toBe("confirm_ask");
    expect(await listDeals()).toHaveLength(0);
    const rows = await outboxRows();
    expect(rows.some((r) => r.text.includes("menunggu keputusan"))).toBe(true);

    const chosen = await handleWhatsAppMessage(
      { waMessageId: msgId("lpi-ya-10kg"), fromPhone: PELELANG_PHONE, text: "ya yang 10 kg" },
      { agentRunner: runner as never },
    );
    expect(chosen.action).toBe("confirmed");
    const deals = await listDeals();
    expect(deals).toHaveLength(1);
    expect(deals[0]?.kg).toBe(10);
    expect(deals[0]?.pricePerKg).toBe(25000);
  });
});
