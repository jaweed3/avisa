import { beforeEach, describe, expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import { getDb, pingDb } from "../src/db/client";
import {
  batches,
  deals,
  outbox,
  partnerRequests,
  partnerWaitlist,
  waPendingActions,
} from "../src/db/schema";
import type { AuthActor } from "../src/lib/auth-guard";
import {
  approveAllocation,
  confirmBatches,
  listSupply,
  planAllocation,
} from "../src/modules/allocation/service";
import {
  listDeals,
  listReceivables,
  requestDealAdjustment,
  sendPaymentReminders,
  settleDeal,
} from "../src/modules/deals/service";
import { listOffers, respondOffer } from "../src/modules/offers/service";
import { joinPartnerWaitlist, quotePartnerRequest } from "../src/modules/requests/service";
import { handlePendingReply } from "../src/modules/wa/pending";
import { resetTestDb } from "./helpers/db";

const dbUp = await pingDb();
const OWNER = "partner-pasar-segar";
const OTHER = "partner-resto-bahari";
const PELELANG: AuthActor = {
  userId: "user-pelelang",
  email: "",
  name: "Pelelang",
  role: "pelelang",
  partnerId: null,
};
const MITRA: AuthActor = {
  userId: "user-pasar-segar",
  email: "",
  name: "Pasar Segar",
  role: "mitra",
  partnerId: OWNER,
};
const OTHER_MITRA: AuthActor = { ...MITRA, userId: "user-resto", partnerId: OTHER };

async function lockedDeal(kg = 30, species = "tongkol") {
  const [batch] = await confirmBatches([
    { species, kg, grade: "A", ice: "aman", boundPartnerId: OWNER },
  ]);
  const plan = await planAllocation([batch!.id]);
  await approveAllocation(plan.id);
  const offer = (await listOffers()).find(
    (row) => row.partnerId === OWNER && row.batchId === batch!.id && row.status === "sent",
  );
  if (!offer) throw new Error("offer tidak terbentuk");
  const outcome = await respondOffer(offer.id, { action: "accept" }, OWNER);
  if (outcome.status !== "accepted") throw new Error("deal tidak terkunci");
  return { batch: batch!, offer, deal: outcome.deal };
}

const pendingRows = () => getDb().select().from(waPendingActions);
const outboxRows = () => getDb().select().from(outbox);
const storedDeal = async (id: string) => (await listDeals()).find((deal) => deal.id === id);

describe.skipIf(!dbUp)("prioritas 5 timbang batal utang", () => {
  beforeEach(async () => {
    await resetTestDb({ resetRate: true, reseedPartners: true });
  });

  test("timbang mitra menunggu LPI, YA mengoreksi piutang dan sisa lepas ke antrean", async () => {
    const { deal, batch } = await lockedDeal(30);
    await getDb().update(batches).set({ boundPartnerId: null }).where(eq(batches.id, batch.id));
    await joinPartnerWaitlist(OTHER, { species: "tongkol", kg: 3, grade: "A" });
    const result = await requestDealAdjustment(MITRA, {
      action: "weigh",
      species: "tongkol",
      actual_kg: 27,
    });
    expect(result.status).toBe("pending");
    expect(result.message).toContain("27 kg");
    expect((await storedDeal(deal.id))?.receivable).toBe(deal.receivable);
    expect((await pendingRows()).filter((row) => row.status === "pending")).toHaveLength(1);
    expect(
      (await outboxRows()).some(
        (row) => row.partnerId === "pelelang" && row.text.includes("27 kg"),
      ),
    ).toBe(true);

    const free = await handlePendingReply(PELELANG, "ya tongkolnya yang tadi");
    expect(free.handled).toBe(false);
    expect((await storedDeal(deal.id))?.actualKg).toBeNull();

    const ya = await handlePendingReply(PELELANG, "YA");
    expect(ya.reply).toContain("27 kg");
    const corrected = await storedDeal(deal.id);
    expect(corrected?.actualKg).toBe(27);
    expect(corrected?.receivable).toBe(27 * deal.pricePerKg);
    expect(corrected?.outstanding).toBe(27 * deal.pricePerKg);
    const queue = await getDb().select().from(partnerWaitlist);
    expect(queue[0]?.status).toBe("matched");
    const requests = await getDb().select().from(partnerRequests);
    expect(
      requests.some(
        (row) => row.partnerId === OTHER && row.status === "hold" && row.fulfilledKg === 3,
      ),
    ).toBe(true);
    expect((await listSupply()).find((row) => row.batch.id === batch.id)?.remainingKg).toBe(0);

    const again = await requestDealAdjustment(MITRA, {
      action: "weigh",
      species: "tongkol",
      actual_kg: 27,
    });
    expect(again.message).toContain("sudah tercatat");
    expect(
      (await pendingRows()).filter((row) => row.status === "pending" && row.kind === "deal.weigh"),
    ).toHaveLength(0);
  });

  test("timbang LPI tetap konfirmasi, TIDAK menjaga angka, kilo mustahil dan lunas ditolak", async () => {
    const { deal } = await lockedDeal(30);
    await expect(
      requestDealAdjustment(MITRA, { action: "weigh", species: "tongkol", actual_kg: 0 }),
    ).rejects.toThrow("lebih dari nol");
    await expect(
      requestDealAdjustment(MITRA, { action: "weigh", species: "tongkol", actual_kg: 31 }),
    ).rejects.toThrow("melebihi stok");
    const result = await requestDealAdjustment(PELELANG, {
      action: "weigh",
      species: "tongkol",
      actual_kg: 27,
      partner_name: "Pasar Segar",
    });
    expect(result.message).toContain("Belum saya eksekusi");
    const tidak = await handlePendingReply(PELELANG, "TIDAK");
    expect(tidak.reply).toContain("tidak jadi");
    expect((await storedDeal(deal.id))?.actualKg).toBeNull();
    expect(
      (await outboxRows()).some(
        (row) => row.partnerId === OWNER && row.text.includes("belum bisa disetujui"),
      ),
    ).toBe(true);

    await settleDeal(deal.id, 30, deal.receivable);
    await expect(
      requestDealAdjustment(PELELANG, {
        action: "weigh",
        species: "tongkol",
        actual_kg: 27,
        partner_name: "Pasar Segar",
      }),
    ).rejects.toThrow("sudah lunas");
  });

  test("batal penawaran dan permintaan belum deal langsung melepas stok", async () => {
    const [batch] = await confirmBatches([
      { species: "tongkol", kg: 20, grade: "A", ice: "aman", boundPartnerId: OWNER },
    ]);
    const plan = await planAllocation([batch!.id]);
    await approveAllocation(plan.id);
    const originalOffer = (await listOffers()).find((row) => row.batchId === batch!.id);
    const cancelledOffer = await requestDealAdjustment(MITRA, {
      action: "cancel",
      species: "tongkol",
    });
    expect(cancelledOffer.status).toBe("cancelled");
    expect((await listOffers()).find((row) => row.id === originalOffer?.id)?.status).toBe(
      "rejected",
    );

    await quotePartnerRequest(OWNER, { species: "cakalang", kg: 5, grade: "A" });
    const cancelledRequest = await requestDealAdjustment(MITRA, {
      action: "cancel",
      species: "cakalang",
    });
    expect(cancelledRequest.status).toBe("cancelled");
    expect(
      (await getDb().select().from(partnerRequests)).some((row) => row.status === "cancelled"),
    ).toBe(true);
  });

  test("batal deal terkunci butuh LPI, TIDAK menjaga, YA idempoten, mitra lain ditolak", async () => {
    const { deal } = await lockedDeal(30);
    await expect(
      requestDealAdjustment(OTHER_MITRA, { action: "cancel", deal_id: deal.id }),
    ).rejects.toThrow("transaksinya sendiri");
    await requestDealAdjustment(MITRA, {
      action: "cancel",
      species: "tongkol",
      reason: "kendaraan rusak",
    });
    expect((await storedDeal(deal.id))?.status).toBe("locked");
    const tidak = await handlePendingReply(PELELANG, "TIDAK");
    expect(tidak.reply).toContain("tetap berlaku");
    expect((await storedDeal(deal.id))?.status).toBe("locked");
    expect(
      (await outboxRows()).some(
        (row) => row.partnerId === OWNER && row.text.includes("tetap berlaku"),
      ),
    ).toBe(true);

    await getDb().update(deals).set({ paidAmount: 100_000 }).where(eq(deals.id, deal.id));
    await requestDealAdjustment(MITRA, { action: "cancel", species: "tongkol" });
    const ya = await handlePendingReply(PELELANG, "YA");
    expect(ya.reply).toContain("dikembalikan");
    const cancelled = await storedDeal(deal.id);
    expect(cancelled?.status).toBe("cancelled");
    expect(cancelled?.receivable).toBe(0);
    expect(cancelled?.outstanding).toBe(0);
    const again = await requestDealAdjustment(MITRA, { action: "cancel", species: "tongkol" });
    expect(again.status).toBe("already_cancelled");
  });

  test("utang mitra hanya miliknya, LPI melihat penunggak dan catatan faktual", async () => {
    const first = await lockedDeal(10, "tongkol");
    await getDb().execute(
      sql`UPDATE deals SET created_at = ${new Date(Date.now() - 3 * 86_400_000)} WHERE id = ${first.deal.id}`,
    );
    const own = await listReceivables(MITRA);
    expect(own.total_outstanding).toBe(first.deal.receivable);
    expect(own.message).toContain("tongkol");
    expect(own.message).not.toContain("Resto Bahari");
    const all = await listReceivables(PELELANG);
    expect(all.partners[0]?.partner_name).toBe("Pasar Segar");
    expect(all.message).toContain("lewat tempo");
    const detail = await listReceivables(PELELANG, "Pasar Segar");
    expect(detail.reliability?.message).toContain("Catatan Pasar Segar");
    expect(detail.reliability?.message).not.toContain("skor");
  });

  test("pembayaran sebagian menunggu YA, alokasi tertua, berlebih ditolak, mitra dikabari", async () => {
    const first = await lockedDeal(10, "tongkol");
    const second = await lockedDeal(10, "cakalang");
    await getDb().execute(
      sql`UPDATE deals SET created_at = ${new Date(Date.now() - 86_400_000)} WHERE id = ${first.deal.id}`,
    );
    await expect(
      requestDealAdjustment(PELELANG, {
        action: "pay",
        partner_name: "Pasar Segar",
        amount: first.deal.receivable + second.deal.receivable + 1,
      }),
    ).rejects.toThrow("melebihi sisa");
    const amount = first.deal.receivable + 10_000;
    const result = await requestDealAdjustment(PELELANG, {
      action: "pay",
      partner_name: "Pasar Segar",
      amount,
    });
    expect(result.status).toBe("pending");
    expect((await storedDeal(first.deal.id))?.paidAmount).toBe(0);
    const free = await handlePendingReply(PELELANG, "ya pembayarannya yang tadi");
    expect(free.handled).toBe(false);
    const ya = await handlePendingReply(PELELANG, "YA");
    expect(ya.reply).toContain("sudah saya catat");
    expect((await storedDeal(first.deal.id))?.outstanding).toBe(0);
    expect((await storedDeal(second.deal.id))?.paidAmount).toBe(10_000);
    expect(
      (await outboxRows()).some(
        (row) =>
          row.partnerId === OWNER &&
          row.text.includes("Terima kasih") &&
          row.text.includes("Sisa utang"),
      ),
    ).toBe(true);
  });

  test("pengingat lewat tempo cooldown, kill switch, berhenti sesudah lunas", async () => {
    const { deal } = await lockedDeal(10);
    const now = new Date();
    await getDb().execute(
      sql`UPDATE deals SET created_at = ${new Date(now.getTime() - 3 * 86_400_000)} WHERE id = ${deal.id}`,
    );
    expect((await sendPaymentReminders({ now, enabled: false })).reason).toBe("disabled");
    expect((await sendPaymentReminders({ now })).sent).toBe(1);
    await sendPaymentReminders({ now });
    expect(
      (await outboxRows()).filter((row) => row.dedupeKey.startsWith("payment-reminder:partner-")),
    ).toHaveLength(1);
    expect(
      (await outboxRows()).filter((row) => row.dedupeKey.startsWith("payment-reminder-pelelang:")),
    ).toHaveLength(1);
    await getDb().update(deals).set({ paidAmount: deal.receivable }).where(eq(deals.id, deal.id));
    expect(
      (await sendPaymentReminders({ now: new Date(now.getTime() + 4 * 86_400_000) })).sent,
    ).toBe(0);
  });
});
