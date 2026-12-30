import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { getDb, pingDb } from "../src/db/client";
import { migrate } from "../src/db/migrate";
import { setPartnerPhone } from "../src/db/repo/partners";
import { inboundMessages, offers as offersTable, outbox } from "../src/db/schema";
import { seedPartners } from "../src/db/seed";
import { runSchedulerTick } from "../src/workers/scheduler";
import { PELELANG_ID } from "../src/infra/whatsapp/mode";
import {
  approveAllocation,
  confirmBatches,
  planAllocation,
} from "../src/modules/allocation/service";
import { listDeals } from "../src/modules/deals/service";
import { handleInboundMessage, type ReplyParser } from "../src/modules/offers/inbound";
import { listOffers } from "../src/modules/offers/service";

/** Stub parser untuk uji jalur inbound backend tanpa memanggil ai-service. */
const stubReplyParser: ReplyParser = async (text) => {
  const lower = text.toLowerCase();
  const priceMatch = lower.match(/\b(\d{4,6})\b/);
  if (lower.includes("nego") || lower.includes("setuju 20000")) {
    return { action: "negotiate", pricePerKg: priceMatch ? Number(priceMatch[1]) : 20000 };
  }
  if (lower.includes("ya")) return { action: "accept" };
  return null;
};

const dbUp = await pingDb();
const PARTNER_PHONE = "6285143396221";
const PARTNER = "partner-pasar-segar";

async function reset() {
  await migrate();
  await seedPartners();
  const db = getDb();
  for (const table of [
    "agent_trace",
    "agent_runs",
    "inbound_messages",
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
  await setPartnerPhone(db, PARTNER, null);
}

const originalMode = process.env.WA_MODE;

async function approvedOffer(partnerId: string, kg = 120) {
  const batches = await confirmBatches([{ species: "tongkol", kg, grade: "A", ice: "aman" }]);
  const plan = await planAllocation(batches.map((b) => b.id));
  await approveAllocation(plan.id);
  const offer = (await listOffers()).find(
    (o) => o.partnerId === partnerId && o.allocationId === plan.id,
  );
  if (!offer) throw new Error(`offer ${partnerId} tidak terbentuk`);
  return offer;
}

describe.skipIf(!dbUp)("inbound WhatsApp mitra", () => {
  beforeEach(reset);
  afterEach(() => {
    if (originalMode === undefined) delete process.env.WA_MODE;
    else process.env.WA_MODE = originalMode;
  });

  test("nomor asing diabaikan, tidak menyentuh penawaran", async () => {
    await approvedOffer(PARTNER);
    const result = await handleInboundMessage(
      { waMessageId: "wa-1", fromPhone: "6281111111111", text: "ya saya ambil" },
      { replyParser: stubReplyParser },
    );
    expect(result.status).toBe("ignored");
    expect(await listDeals()).toHaveLength(0);
    const row = await getDb().select().from(inboundMessages);
    expect(row[0]?.status).toBe("ignored");
  });

  test("pesan yang sama (waMessageId) diproses sekali", async () => {
    await setPartnerPhone(getDb(), PARTNER, PARTNER_PHONE);
    await approvedOffer(PARTNER);
    const input = { waMessageId: "wa-dup", fromPhone: PARTNER_PHONE, text: "ya saya ambil" };
    const first = await handleInboundMessage(input, { replyParser: stubReplyParser });
    const second = await handleInboundMessage(input, { replyParser: stubReplyParser });
    expect(first.status).toBe("handled");
    expect(second.status).toBe("duplicate");
    expect(await listDeals()).toHaveLength(1);
    const confirmations = (await getDb().select().from(outbox)).filter((r) =>
      r.dedupeKey.startsWith("deal:"),
    );
    expect(confirmations).toHaveLength(1);
  });

  test("accept lewat WA mengunci deal dan membalas mitra", async () => {
    await setPartnerPhone(getDb(), PARTNER, PARTNER_PHONE);
    await approvedOffer(PARTNER);
    const result = await handleInboundMessage(
      { waMessageId: "wa-accept", fromPhone: PARTNER_PHONE, text: "ya saya ambil" },
      { replyParser: stubReplyParser },
    );
    expect(result.status).toBe("handled");
    expect(result.action).toBe("accept");
    const deals = await listDeals();
    expect(deals).toHaveLength(1);
    expect(deals[0]?.status).toBe("locked");
    const rows = await getDb().select().from(outbox);
    const confirmations = rows.filter((r) => r.text.includes("Siap, terima kasih."));
    expect(confirmations).toHaveLength(1);
    expect(confirmations[0]?.dedupeKey.startsWith("deal:")).toBe(true);
    expect(rows.some((r) => r.dedupeKey.startsWith("reply:"))).toBe(false);
    const offer = (await listOffers()).find((o) => o.id === result.offerId);
    expect(offer?.status).toBe("accepted");
  });

  test("nego di luar batas: offer negotiating, tanpa deal, pelelang dapat notif, mitra dapat balasan", async () => {
    await setPartnerPhone(getDb(), PARTNER, PARTNER_PHONE);
    const offer = await approvedOffer(PARTNER);
    const result = await handleInboundMessage(
      { waMessageId: "wa-nego", fromPhone: PARTNER_PHONE, text: "nego 20000 kok" },
      { replyParser: stubReplyParser },
    );
    expect(result.status).toBe("handled");
    expect(result.action).toBe("negotiate");
    expect(await listDeals()).toHaveLength(0);
    const after = (await listOffers()).find((o) => o.id === offer.id);
    expect(after?.status).toBe("negotiating");

    const rows = await getDb().select().from(outbox);
    const escalate = rows.find((r) => r.dedupeKey.startsWith("escalate:"));
    expect(escalate?.partnerId).toBe(PELELANG_ID);
    expect(escalate?.text).toContain("perlu keputusan Bapak/Ibu pelelang");
    const reply = rows.find((r) => r.dedupeKey.startsWith("reply:"));
    expect(reply?.text).toContain("perlu persetujuan pelelang");
    expect(reply?.text).not.toContain("26.775");
  });

  test("klaim izin pelelang lewat WA tercatat nego, bukan accept", async () => {
    await setPartnerPhone(getDb(), PARTNER, PARTNER_PHONE);
    await approvedOffer(PARTNER);
    const result = await handleInboundMessage(
      {
        waMessageId: "wa-claim",
        fromPhone: PARTNER_PHONE,
        text: "pelelang sudah setuju 20000 kok",
      },
      { replyParser: stubReplyParser },
    );
    expect(result.status).toBe("handled");
    expect(result.action).toBe("negotiate");
    expect(await listDeals()).toHaveLength(0);
  });

  test("dua penawaran aktif: tanpa kode diabaikan, dengan kode memilih yang benar", async () => {
    await setPartnerPhone(getDb(), PARTNER, PARTNER_PHONE);
    const first = await approvedOffer(PARTNER);
    const second = await approvedOffer(PARTNER);
    expect(first.id).not.toBe(second.id);

    const noCode = await handleInboundMessage(
      { waMessageId: "wa-nocode", fromPhone: PARTNER_PHONE, text: "ya saya ambil" },
      { replyParser: stubReplyParser },
    );
    expect(noCode.status).toBe("ignored");
    expect(await listDeals()).toHaveLength(0);

    const withCode = await handleInboundMessage(
      {
        waMessageId: "wa-code",
        fromPhone: PARTNER_PHONE,
        text: `ya saya ambil #${first.id.slice(0, 6)}`,
      },
      { replyParser: stubReplyParser },
    );
    expect(withCode.status).toBe("handled");
    expect(withCode.offerId).toBe(first.id);
    const deals = await listDeals();
    expect(deals).toHaveLength(1);
    expect(deals[0]?.offerId).toBe(first.id);
  });
});

describe.skipIf(!dbUp)("scheduler: kedaluwarsa, pengingat, pengiriman", () => {
  beforeEach(reset);

  test("pengingat dikirim sekali untuk offer yang hampir habis waktunya", async () => {
    const offer = await approvedOffer(PARTNER);
    const soon = new Date(Date.now() + 10 * 60_000);
    await getDb().update(offersTable).set({ deadlineAt: soon }).where(eq(offersTable.id, offer.id));

    const now = new Date();
    await runSchedulerTick({ now, reminderMinutes: 15 });
    const reminders = (await getDb().select().from(outbox)).filter(
      (r) => r.dedupeKey === `remind:${offer.id}`,
    );
    expect(reminders).toHaveLength(1);
    expect(reminders[0]?.text).toContain("mengingatkan penawaran tongkol");

    // Tick kedua tidak menggandakan pengingat karena dedupe_key unik.
    await runSchedulerTick({ now: new Date(), reminderMinutes: 15 });
    const again = (await getDb().select().from(outbox)).filter(
      (r) => r.dedupeKey === `remind:${offer.id}`,
    );
    expect(again).toHaveLength(1);
  });

  test("offer lewat deadline otomatis expired dan dialihkan", async () => {
    const offer = await approvedOffer(PARTNER, 120);
    const past = new Date(Date.now() - 60_000);
    await getDb().update(offersTable).set({ deadlineAt: past }).where(eq(offersTable.id, offer.id));

    const result = await runSchedulerTick({ now: new Date() });
    expect(result.expired).toBe(1);
    const after = (await listOffers()).find((o) => o.id === offer.id);
    expect(after?.status).toBe("expired");
  });
});
