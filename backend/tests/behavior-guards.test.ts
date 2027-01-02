import { beforeEach, describe, expect, test } from "bun:test";
import { closeDb, getDb, pingDb } from "../src/db/client";
import { insertTrace } from "../src/db/repo/agent";
import { allocations, outbox, offers } from "../src/db/schema";
import { listTrace } from "../src/modules/agent-log/service";
import { offerOutcomeMessage } from "../src/modules/offers/outcome";
import {
  approveAllocation,
  confirmBatches,
  planAllocation,
} from "../src/modules/allocation/service";
import { settleDeal } from "../src/modules/deals/service";
import { listOffers, respondOffer, sendOffers } from "../src/modules/offers/service";
import { createApp } from "../src/app";
import { loginCookie } from "./helpers/auth";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../src/shared/errors";
import { resetTestDb } from "./helpers/db";

const dbUp = await pingDb();

async function reset() {
  await resetTestDb();
}

/** Satu batch 120 kg, rencana draft, siap di-approve. */
async function plannedBatch() {
  const rows = await confirmBatches([{ species: "tongkol", kg: 120, grade: "A", ice: "aman" }]);
  return planAllocation(rows.map((r) => r.id));
}

describe.skipIf(!dbUp)("batas transaksi dan idempotensi", () => {
  beforeEach(reset);

  test("planAllocation gagal tidak meninggalkan alokasi yatim", async () => {
    const rows = await confirmBatches([{ species: "tongkol", kg: 60, grade: "A", ice: "aman" }]);
    const before = await getDb().select().from(allocations);
    const batchId = rows[0]?.id;
    if (!batchId) throw new Error("batch kosong");

    await expect(planAllocation([batchId, "batch-yang-tidak-ada"])).rejects.toBeInstanceOf(
      NotFoundError,
    );
    const after = await getDb().select().from(allocations);
    expect(after.length).toBe(before.length);
  });

  test("approve: offer dan outbox ditulis sekali, approve kedua ditolak", async () => {
    const plan = await plannedBatch();
    // Rencana draft sudah mengabari pelelang sekali; approve menambah satu baris per offer.
    const first = await approveAllocation(plan.id);
    expect(first.offers.length).toBeGreaterThan(0);
    // Satu baris outbox per offer: gate approve yang mengirim, bukan panggilan terpisah.
    // (Intro onboarding mitra bernomor, bila ada, baris terpisah di luar hitungan offer.)
    const sesudah = await getDb().select().from(outbox);
    expect(sesudah.filter((r) => r.dedupeKey.startsWith("offer:"))).toHaveLength(
      first.offers.length,
    );

    await expect(approveAllocation(plan.id)).rejects.toBeInstanceOf(ConflictError);
    // Idempoten: kirim ulang alokasi approved mengembalikan offer yang sama, bukan dobel.
    const again = await sendOffers(plan.id);
    expect(again.map((o) => o.id).sort()).toEqual(first.offers.map((o) => o.id).sort());
    expect(await getDb().select().from(offers)).toHaveLength(first.offers.length);
    expect(await getDb().select().from(outbox)).toHaveLength(sesudah.length);
  });

  test("accept dengan harga lain ditolak, wajib lewat negotiate", async () => {
    const plan = await plannedBatch();
    await approveAllocation(plan.id);
    const offer = (await listOffers()).find((o) => o.partnerId === "partner-pasar-segar");
    if (!offer) throw new Error("offer kosong");

    await expect(
      respondOffer(offer.id, { action: "accept", pricePerKg: 27000 }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect((await listOffers()).find((o) => o.id === offer.id)?.status).toBe("sent");

    const negotiated = await respondOffer(offer.id, {
      action: "negotiate",
      pricePerKg: 27000,
    });
    if (negotiated.status !== "accepted") throw new Error("nego dalam batas harus jadi deal");
    expect(negotiated.deal.pricePerKg).toBe(27000);
  });

  test("deal terkunci menulis outbox konfirmasi di transaksi yang sama", async () => {
    const plan = await plannedBatch();
    await approveAllocation(plan.id);
    const offer = (await listOffers())[0];
    if (!offer) throw new Error("offer kosong");
    const accepted = await respondOffer(offer.id, { action: "accept" });
    if (accepted.status !== "accepted") throw new Error("deal tidak terbentuk");
    const keys = (await getDb().select().from(outbox)).map((row) => row.dedupeKey);
    expect(keys).toContain(`deal:${accepted.deal.id}`);
  });
});

describe.skipIf(!dbUp)("error domain punya makna HTTP", () => {
  beforeEach(reset);

  test("offer tidak ada, bukan milik mitra, dan accept kedua", async () => {
    await expect(respondOffer("tidak-ada", { action: "accept" })).rejects.toBeInstanceOf(
      NotFoundError,
    );

    const plan = await plannedBatch();
    await approveAllocation(plan.id);
    const offer = (await listOffers())[0];
    if (!offer) throw new Error("offer kosong");

    await expect(
      respondOffer(offer.id, { action: "accept" }, "partner-bukan-pemilik"),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await respondOffer(offer.id, { action: "accept" });
    await expect(respondOffer(offer.id, { action: "accept" })).rejects.toBeInstanceOf(
      ConflictError,
    );
  });

  test("settle hanya untuk deal locked, selisih timbang mengoreksi piutang", async () => {
    const plan = await plannedBatch();
    await approveAllocation(plan.id);
    // 120 kg dipecah ke beberapa mitra (60/50/10); urutan listOffers tidak stabil.
    // Ambil jatah terbesar supaya kilo timbang 27 kg tidak melebihi stok deal.
    const offer = [...(await listOffers())].sort((a, b) => b.kg - a.kg)[0];
    if (!offer) throw new Error("offer kosong");
    const accepted = await respondOffer(offer.id, { action: "accept" });
    if (accepted.status !== "accepted") throw new Error("deal tidak terbentuk");
    const deal = accepted.deal;

    const settled = await settleDeal(deal.id, 27, 300000);
    expect(settled.status).toBe("settled");
    expect(settled.receivable).toBe(Math.round(27 * deal.pricePerKg));
    expect(settled.outstanding).toBe(settled.receivable - 300000);

    expect((await settleDeal(deal.id, 27, 0)).alreadyApplied).toBe(true);
    await expect(settleDeal("deal-tidak-ada", 27, 0)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe.skipIf(!dbUp)("filter trace di database", () => {
  beforeEach(reset);

  test("listTrace(allocationId) hanya mengembalikan trace alokasi itu", async () => {
    const db = getDb();
    await insertTrace(db, {
      runId: "run-a",
      step: 1,
      tool: "allocation.approve",
      thinking: "",
      input: { allocationId: "alloc-a" },
      output: "ok",
    });
    await insertTrace(db, {
      runId: "run-a",
      step: 2,
      tool: "allocation.approve",
      thinking: "",
      input: { allocationId: "alloc-b" },
      output: "ok",
    });
    await insertTrace(db, {
      runId: "run-a",
      step: 3,
      tool: "report.daily",
      thinking: "",
      input: {},
      output: "ok",
    });

    const onlyA = await listTrace("alloc-a");
    expect(onlyA).toHaveLength(1);
    expect(onlyA[0]?.allocationId).toBe("alloc-a");
    expect(await listTrace()).toHaveLength(3);
    await closeDb();
  });
});

describe.skipIf(!dbUp)("kontrak HTTP route", () => {
  const app = createApp();
  beforeEach(reset);

  test("respond menjaga bentuk {offer, deal, next, redistributed}", async () => {
    const cookie = await loginCookie(app, "pelelang@avisa.demo");
    const plan = await plannedBatch();
    await approveAllocation(plan.id);
    const offer = (await listOffers())[0];
    if (!offer) throw new Error("offer kosong");
    const response = await app.handle(
      new Request(`http://localhost/api/offers/${offer.id}/respond`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ action: "accept" }),
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      success: boolean;
      data: {
        offer: { id: string; status: string };
        deal: { status: string } | null;
        next: string;
        redistributed: unknown;
      };
    };
    expect(body.success).toBe(true);
    expect(body.data.offer).toEqual({ id: offer.id, status: "accepted" });
    expect(body.data.deal?.status).toBe("locked");
    expect(body.data.next).toContain("Siap, terima kasih.");
    expect(body.data.next).toContain("sudah kami catat");
    expect(body.data.redistributed).toBeNull();
  });

  test("error domain dipetakan ke status HTTP dan kode error baku", async () => {
    const cookie = await loginCookie(app, "pelelang@avisa.demo");
    const notFound = await app.handle(
      new Request("http://localhost/api/offers/tidak-ada/respond", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ action: "accept" }),
      }),
    );
    expect(notFound.status).toBe(404);
    expect(((await notFound.json()) as { code: string }).code).toBe("OFFER_NOT_FOUND");

    const plan = await plannedBatch();
    const allocationNotFound = await app.handle(
      new Request("http://localhost/api/allocations/alokasi-tidak-ada/approve", {
        method: "POST",
        headers: { cookie },
      }),
    );
    expect(allocationNotFound.status).toBe(404);
    expect(((await allocationNotFound.json()) as { code: string }).code).toBe(
      "ALLOCATION_NOT_FOUND",
    );

    await approveAllocation(plan.id);
    const doubleApprove = await app.handle(
      new Request(`http://localhost/api/allocations/${plan.id}/approve`, {
        method: "POST",
        headers: { cookie },
      }),
    );
    expect(doubleApprove.status).toBe(409);
    expect(((await doubleApprove.json()) as { code: string }).code).toBe(
      "INVALID_STATE_TRANSITION",
    );
  });
});

describe.skipIf(!dbUp)("harga nego yang dieskalasi", () => {
  beforeEach(reset);

  test("approval pelelang mengunci deal di harga dan kilo nego, bukan harga penawaran", async () => {
    const plan = await plannedBatch();
    await approveAllocation(plan.id);
    const offer = (await listOffers()).find((o) => o.partnerId === "partner-pasar-segar");
    if (!offer) throw new Error("offer pasar-segar tidak terbentuk");
    // Harga penawaran mengikuti harga kemarin Pasar Segar (28.000).
    expect(offer.pricePerKg).toBe(28000);

    // Rp20.000 di bawah batas izin Rp26.775: naik ke pelelang, harga & kilo nego disimpan.
    const nego = await respondOffer(offer.id, { action: "negotiate", pricePerKg: 20000, kg: 6 });
    expect(nego.status).toBe("negotiating");

    const approved = await respondOffer(offer.id, {
      action: "accept",
      approvedByPelelang: true,
    });
    if (approved.status !== "accepted") throw new Error("approval pelelang harus mengunci deal");
    expect(approved.deal.pricePerKg).toBe(20000);
    expect(approved.deal.kg).toBe(6);
    expect(approved.deal.receivable).toBe(Math.round(6 * 20000));
    expect(offerOutcomeMessage(approved)).toContain(
      "Alhamdulillah Pak/Bu, pelelangnya setuju sama harga negonya.",
    );
    expect(offerOutcomeMessage(approved)).toContain("subtotalnya");
  });

  test("nego ulang saat negotiating memperbarui harga yang dipakai approval", async () => {
    const plan = await plannedBatch();
    await approveAllocation(plan.id);
    const offer = (await listOffers()).find((o) => o.partnerId === "partner-pasar-segar");
    if (!offer) throw new Error("offer pasar-segar tidak terbentuk");

    const first = await respondOffer(offer.id, { action: "negotiate", pricePerKg: 20000 });
    expect(first.status).toBe("negotiating");
    const second = await respondOffer(offer.id, { action: "negotiate", pricePerKg: 21000 });
    expect(second.status).toBe("negotiating");
    const row = (await listOffers()).find((o) => o.id === offer.id);
    expect(row?.negotiatedPricePerKg).toBe(21000);

    const approved = await respondOffer(offer.id, {
      action: "accept",
      approvedByPelelang: true,
    });
    if (approved.status !== "accepted") throw new Error("approval harus mengunci deal");
    expect(approved.deal.pricePerKg).toBe(21000);
  });

  test("nego dalam batas izin tetap memakai harga nego", async () => {
    const plan = await plannedBatch();
    await approveAllocation(plan.id);
    const offer = (await listOffers()).find((o) => o.partnerId === "partner-pasar-segar");
    if (!offer) throw new Error("offer pasar-segar tidak terbentuk");

    const outcome = await respondOffer(offer.id, { action: "negotiate", pricePerKg: 27000 });
    if (outcome.status !== "accepted") throw new Error("nego dalam batas harus jadi deal");
    expect(outcome.deal.pricePerKg).toBe(27000);
    await closeDb();
  });
});
