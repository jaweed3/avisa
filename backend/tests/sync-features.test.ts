import { beforeEach, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createApp } from "../src/app";
import { getDb, pingDb } from "../src/db/client";
import { batches, offers } from "../src/db/schema";
import { resetRateLimits } from "../src/lib/rate-limit";
import {
  approveAllocation,
  confirmBatches,
  planAllocation,
} from "../src/modules/allocation/service";
import { newId } from "../src/shared/id";
import { loginCookie } from "./helpers/auth";

const dbUp = await pingDb();

async function resetOperationalData() {
  const db = getDb();
  await db.execute(sql`DELETE FROM deals`);
  await db.execute(sql`DELETE FROM offers`);
  await db.execute(sql`DELETE FROM allocation_lines`);
  await db.execute(sql`DELETE FROM allocations`);
  await db.execute(sql`DELETE FROM batches`);
  await db.execute(sql`DELETE FROM events`);
  await db.execute(sql`DELETE FROM outbox`);
  resetRateLimits();
}

describe.skipIf(!dbUp)("Sinkronisasi FE-BE: CRUD stok, S3 proxy, alokasi manual, deal pay", () => {
  const app = createApp();
  beforeEach(resetOperationalData);

  test("PATCH & DELETE /api/batches/:id menghormati alokasi aktif", async () => {
    const cookie = await loginCookie(app, "pelelang@avisa.demo");
    const createRes = await app.handle(
      new Request("http://localhost/api/batches", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          batches: [
            {
              species: "tenggiri",
              kg: 50,
              grade: "A",
              ice: "aman",
              origin_label: "KM Harapan",
              condition_note: "Segar es penuh",
            },
          ],
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      data: { batches: Array<{ id: string; origin_label: string; photos: string[] }> };
    };
    const batchId = created.data.batches[0]?.id ?? "";
    expect(created.data.batches[0]?.origin_label).toBe("KM Harapan");
    expect(created.data.batches[0]?.photos).toEqual([]);

    // Tolak URL S3/eksternal langsung di field photos
    const badPhotoRes = await app.handle(
      new Request(`http://localhost/api/batches/${batchId}`, {
        method: "PATCH",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ photos: ["http://127.0.0.1:9000/avisa/test.png"] }),
      }),
    );
    expect(badPhotoRes.status).toBe(400);

    // Edit valid
    const patchRes = await app.handle(
      new Request(`http://localhost/api/batches/${batchId}`, {
        method: "PATCH",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ kg: 60, ice: "menipis", ask_price_per_kg: 31000 }),
      }),
    );
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as {
      data: { batch: { kg: number; ice: string; ask_price_per_kg: number } };
    };
    expect(patched.data.batch).toMatchObject({ kg: 60, ice: "menipis", ask_price_per_kg: 31000 });

    // Buat draft alokasi agar batch terikat (harga 31000 masih di bawah plafon Resto Bahari 32000)
    const plan = await planAllocation([batchId]);
    expect(plan.items.length).toBeGreaterThan(0);
    const shrinkRes = await app.handle(
      new Request(`http://localhost/api/batches/${batchId}`, {
        method: "PATCH",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ kg: 1 }),
      }),
    );
    expect(shrinkRes.status).toBe(409);

    const blockedDelete = await app.handle(
      new Request(`http://localhost/api/batches/${batchId}`, {
        method: "DELETE",
        headers: { cookie },
      }),
    );
    expect(blockedDelete.status).toBe(409);

    // Hapus draft -> stok bebas -> hapus batch berhasil
    const delDraft = await app.handle(
      new Request(`http://localhost/api/allocations/${plan.id}`, {
        method: "DELETE",
        headers: { cookie },
      }),
    );
    expect(delDraft.status).toBe(200);

    const delBatch = await app.handle(
      new Request(`http://localhost/api/batches/${batchId}`, {
        method: "DELETE",
        headers: { cookie },
      }),
    );
    expect(delBatch.status).toBe(200);
  });

  test("POST /api/allocations/manual & expired filter & delete draft guard", async () => {
    const cookie = await loginCookie(app, "pelelang@avisa.demo");
    const [fresh, expired] = await confirmBatches([
      { species: "tongkol", kg: 40, grade: "A", ice: "aman" },
      { species: "kembung", kg: 20, grade: "B", ice: "habis" },
    ]);
    if (!fresh || !expired) throw new Error("batch tidak terbentuk");
    await getDb()
      .update(batches)
      .set({ status: "expired" })
      .where(sql`id = ${expired.id}`);

    // Expired dikecualikan dari planAllocation
    const autoPlan = await planAllocation([expired.id]);
    expect(autoPlan.items).toHaveLength(0);

    // Grade mismatch ditolak 400
    const badGrade = await app.handle(
      new Request("http://localhost/api/allocations/manual", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          items: [
            {
              batch_id: fresh.id,
              partner_id: "partner-pengolah-pindang",
              kg: 10,
              price_per_kg: 12000,
            },
          ],
        }),
      }),
    );
    expect(badGrade.status).toBe(400);

    // Manual draft valid
    const okRes = await app.handle(
      new Request("http://localhost/api/allocations/manual", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          items: [
            {
              batch_id: fresh.id,
              partner_id: "partner-resto-bahari",
              kg: 25,
              price_per_kg: 32000,
              reason: "Uji alokasi manual",
            },
          ],
        }),
      }),
    );
    expect(okRes.status).toBe(201);
    const created = (await okRes.json()) as { data: { allocation: { id: string } } };
    await approveAllocation(created.data.allocation.id);

    // Approved tidak bisa dihapus
    const delApproved = await app.handle(
      new Request(`http://localhost/api/allocations/${created.data.allocation.id}`, {
        method: "DELETE",
        headers: { cookie },
      }),
    );
    expect(delApproved.status).toBe(409);
  });

  test("redistribusi manual, enrichment offer/deal, ticket code, settle=0, dan deals/pay", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const mitraCookie = await loginCookie(app, "bahari@avisa.demo");

    const [batch] = await confirmBatches([
      { species: "kakap", kg: 30, grade: "A", ice: "aman", originLabel: "KM Laut Biru" },
    ]);
    if (!batch) throw new Error("batch kosong");
    const plan = await planAllocation([batch.id]);
    await approveAllocation(plan.id);

    // Enriched GET /api/offers
    const offersRes = await app.handle(
      new Request("http://localhost/api/offers", { headers: { cookie: mitraCookie } }),
    );
    const offersBody = (await offersRes.json()) as {
      data: { items: Array<{ id: string; species: string; grade: string; origin_label: string }> };
    };
    expect(offersBody.data.items[0]).toMatchObject({
      species: "kakap",
      grade: "A",
      origin_label: "KM Laut Biru",
    });

    // Terima offer -> cek ticket_code AVS-XXXX dan enrichment di GET /api/deals
    const offerId = offersBody.data.items[0]?.id ?? "";
    const acceptRes = await app.handle(
      new Request(`http://localhost/api/offers/${offerId}/respond`, {
        method: "POST",
        headers: { cookie: mitraCookie, "content-type": "application/json" },
        body: JSON.stringify({ action: "accept" }),
      }),
    );
    expect(acceptRes.status).toBe(200);
    const acceptBody = (await acceptRes.json()) as {
      data: { deal: { id: string; ticket_code: string; receivable: number; species: string } };
    };
    expect(acceptBody.data.deal.ticket_code).toMatch(/^AVS-[A-Z0-9]{4}$/);
    expect(acceptBody.data.deal.species).toBe("kakap");

    // Settle parsial
    const dealId = acceptBody.data.deal.id;
    const partialAmount = 200000;
    const settleRes = await app.handle(
      new Request(`http://localhost/api/deals/${dealId}/settle`, {
        method: "POST",
        headers: { cookie: pelelangCookie, "content-type": "application/json" },
        body: JSON.stringify({ actual_kg: 30, paid_amount: partialAmount }),
      }),
    );
    expect(settleRes.status).toBe(200);
    const settled = (await settleRes.json()) as {
      data: { deal: { receivable: number; outstanding: number } };
    };
    expect(settled.data.deal.outstanding).toBe(settled.data.deal.receivable - partialAmount);

    // Setelah seluruh offer & deal milik alokasi tuntas, status alokasi otomatis menjadi "done"
    const allocAfterSettle = await app.handle(
      new Request(`http://localhost/api/allocations/${plan.id}`, {
        headers: { cookie: pelelangCookie },
      }),
    );
    const allocBody = (await allocAfterSettle.json()) as {
      data: { allocation: { status: string } };
    };
    expect(allocBody.data.allocation.status).toBe("done");

    // Overpay ditolak 400
    const overpay = await app.handle(
      new Request(`http://localhost/api/deals/${dealId}/pay`, {
        method: "POST",
        headers: { cookie: pelelangCookie, "content-type": "application/json" },
        body: JSON.stringify({ amount: settled.data.deal.outstanding + 1000 }),
      }),
    );
    expect(overpay.status).toBe(400);

    // Pelunasan lunas
    const payRes = await app.handle(
      new Request(`http://localhost/api/deals/${dealId}/pay`, {
        method: "POST",
        headers: { cookie: pelelangCookie, "content-type": "application/json" },
        body: JSON.stringify({ amount: settled.data.deal.outstanding }),
      }),
    );
    expect(payRes.status).toBe(200);
    const paid = (await payRes.json()) as { data: { deal: { outstanding: number } } };
    expect(paid.data.deal.outstanding).toBe(0);

    // Redistribusi manual pada rejected offer fresh (di alokasi approved tersendiri)
    const [redistBatch] = await confirmBatches([
      { species: "tongkol", kg: 20, grade: "A", ice: "aman" },
    ]);
    if (!redistBatch) throw new Error("batch redistribusi kosong");
    const redistPlan = await planAllocation([redistBatch.id]);
    await approveAllocation(redistPlan.id);
    const manualOfferId = newId();
    await getDb()
      .insert(offers)
      .values({
        id: manualOfferId,
        allocationId: redistPlan.id,
        batchId: redistBatch.id,
        partnerId: "partner-resto-bahari",
        kg: 10,
        pricePerKg: 32000,
        status: "rejected",
        deadlineAt: new Date(Date.now() + 60_000),
      });
    const wrongGrade = await app.handle(
      new Request(`http://localhost/api/offers/${manualOfferId}/redistribute`, {
        method: "POST",
        headers: { cookie: pelelangCookie, "content-type": "application/json" },
        body: JSON.stringify({ partner_id: "partner-pengolah-pindang", kg: 10 }),
      }),
    );
    expect(wrongGrade.status).toBe(400);

    const okRedist = await app.handle(
      new Request(`http://localhost/api/offers/${manualOfferId}/redistribute`, {
        method: "POST",
        headers: { cookie: pelelangCookie, "content-type": "application/json" },
        body: JSON.stringify({
          partner_id: "partner-resto-layar",
          kg: 10,
          price_per_kg: 30000,
        }),
      }),
    );
    expect(okRedist.status).toBe(200);

    // Double redistribute ditolak 409
    const dupRedist = await app.handle(
      new Request(`http://localhost/api/offers/${manualOfferId}/redistribute`, {
        method: "POST",
        headers: { cookie: pelelangCookie, "content-type": "application/json" },
        body: JSON.stringify({ partner_id: "partner-pasar-segar", kg: 10 }),
      }),
    );
    expect(dupRedist.status).toBe(409);
  });

  test("validasi keamanan endpoint foto proxy (path traversal & magic bytes)", async () => {
    const cookie = await loginCookie(app, "pelelang@avisa.demo");

    const badPath = await app.handle(
      new Request("http://localhost/api/batches/photos/not-a-date/evil.sh", {
        headers: { cookie },
      }),
    );
    expect(badPath.status).toBe(400);

    const fakePng = new FormData();
    fakePng.append("file", new File(["<svg></svg>"], "fake.png", { type: "image/png" }));
    const spoofRes = await app.handle(
      new Request("http://localhost/api/batches/photos", {
        method: "POST",
        headers: { cookie },
        body: fakePng,
      }),
    );
    expect(spoofRes.status).toBe(400);
  });

  test("POST /api/allocations/:id/complete menutup alokasi approved secara manual", async () => {
    const cookie = await loginCookie(app, "pelelang@avisa.demo");
    const [batch] = await confirmBatches([
      { species: "cakalang", kg: 20, grade: "A", ice: "aman" },
    ]);
    if (!batch) throw new Error("batch kosong");
    const plan = await planAllocation([batch.id]);

    // Draft tidak bisa langsung ditandai selesai
    const badDraft = await app.handle(
      new Request(`http://localhost/api/allocations/${plan.id}/complete`, {
        method: "POST",
        headers: { cookie },
      }),
    );
    expect(badDraft.status).toBe(409);

    await approveAllocation(plan.id);
    const okComplete = await app.handle(
      new Request(`http://localhost/api/allocations/${plan.id}/complete`, {
        method: "POST",
        headers: { cookie },
      }),
    );
    expect(okComplete.status).toBe(200);
    const body = (await okComplete.json()) as { data: { allocation: { status: string } } };
    expect(body.data.allocation.status).toBe("done");
  });
});
