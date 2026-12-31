import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { and, eq, isNull, sql } from "drizzle-orm";
import { createApp } from "../src/app";
import { getDb, pingDb } from "../src/db/client";
import { setPartnerPhone } from "../src/db/repo/partners";
import { insertDeal } from "../src/db/repo/deals";
import { partnerDemands } from "../src/db/schema";
import { resetRateLimits } from "../src/lib/rate-limit";
import { newId } from "../src/shared/id";
import { loginCookie } from "./helpers/auth";

const dbUp = await pingDb();

async function resetPartnerPhonesAndDeals() {
  const db = getDb();
  await db.execute(sql`DELETE FROM deals`);
  await setPartnerPhone(db, "partner-resto-bahari", null);
  await setPartnerPhone(db, "partner-resto-layar", null);
  resetRateLimits();
}

async function restoreBahariDefaultDemand() {
  const db = getDb();
  await db
    .delete(partnerDemands)
    .where(
      and(
        eq(partnerDemands.partnerId, "partner-resto-bahari"),
        isNull(partnerDemands.species),
        eq(partnerDemands.grade, "A"),
      ),
    );
  await db.insert(partnerDemands).values({
    id: newId(),
    partnerId: "partner-resto-bahari",
    species: null,
    grade: "A",
    kgPerDay: 60,
    maxPricePerKg: 32000,
    active: true,
  });
}

describe.skipIf(!dbUp)("Portal mitra scoped endpoints", () => {
  const app = createApp();
  beforeEach(resetPartnerPhonesAndDeals);
  afterAll(restoreBahariDefaultDemand);

  test("GET /api/partners/me dan PATCH /api/partners/me hanya mengubah nomor WA sendiri", async () => {
    const bahariCookie = await loginCookie(app, "bahari@avisa.demo");
    const layarCookie = await loginCookie(app, "layar@avisa.demo");

    // GET /api/partners tidak membocorkan phone mitra lain.
    const listRes = await app.handle(
      new Request("http://localhost/api/partners", { headers: { cookie: bahariCookie } }),
    );
    const listBody = (await listRes.json()) as { data: { items: Array<Record<string, unknown>> } };
    expect("phone" in (listBody.data.items[0] ?? {})).toBe(false);

    // Update valid
    const patchRes = await app.handle(
      new Request("http://localhost/api/partners/me", {
        method: "PATCH",
        headers: { cookie: bahariCookie, "content-type": "application/json" },
        body: JSON.stringify({ phone: "6281234567890" }),
      }),
    );
    expect(patchRes.status).toBe(200);
    const patchBody = (await patchRes.json()) as {
      data: { partner: { id: string; phone: string | null } };
    };
    expect(patchBody.data.partner.id).toBe("partner-resto-bahari");
    expect(patchBody.data.partner.phone).toBe("6281234567890");

    // Format invalid ditolak 400
    const badRes = await app.handle(
      new Request("http://localhost/api/partners/me", {
        method: "PATCH",
        headers: { cookie: bahariCookie, "content-type": "application/json" },
        body: JSON.stringify({ phone: "08123456789" }),
      }),
    );
    expect(badRes.status).toBe(400);

    // Duplikat nomor oleh mitra lain ditolak 409 PHONE_ALREADY_USED
    const dupRes = await app.handle(
      new Request("http://localhost/api/partners/me", {
        method: "PATCH",
        headers: { cookie: layarCookie, "content-type": "application/json" },
        body: JSON.stringify({ phone: "6281234567890" }),
      }),
    );
    expect(dupRes.status).toBe(409);
    const dupBody = (await dupRes.json()) as { code: string };
    expect(dupBody.code).toBe("PHONE_ALREADY_USED");

    // Hapus nomor (null) diizinkan
    const clearRes = await app.handle(
      new Request("http://localhost/api/partners/me", {
        method: "PATCH",
        headers: { cookie: bahariCookie, "content-type": "application/json" },
        body: JSON.stringify({ phone: null }),
      }),
    );
    expect(clearRes.status).toBe(200);
    const clearBody = (await clearRes.json()) as { data: { partner: { phone: string | null } } };
    expect(clearBody.data.partner.phone).toBeNull();
  });

  test("GET /api/deals hanya mengembalikan deal milik mitra yang login", async () => {
    const db = getDb();
    await insertDeal(db, {
      id: newId(),
      offerId: newId(),
      batchId: newId(),
      partnerId: "partner-resto-bahari",
      kg: 20,
      pricePerKg: 32000,
      receivable: 640000,
      paidAmount: 0,
      ticketCode: null,
      pickupLocation: null,
      pickupDeadlineAt: null,
      status: "locked",
    });
    await insertDeal(db, {
      id: newId(),
      offerId: newId(),
      batchId: newId(),
      partnerId: "partner-resto-layar",
      kg: 15,
      pricePerKg: 30000,
      receivable: 450000,
      paidAmount: 0,
      ticketCode: null,
      pickupLocation: null,
      pickupDeadlineAt: null,
      status: "locked",
    });

    const bahariCookie = await loginCookie(app, "bahari@avisa.demo");
    const res = await app.handle(
      new Request("http://localhost/api/deals", { headers: { cookie: bahariCookie } }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { items: Array<{ partner_id: string }> } };
    expect(body.data.items).toHaveLength(1);
    expect(body.data.items[0]?.partner_id).toBe("partner-resto-bahari");
  });

  test("POST /api/demands untuk mitra: default ke diri sendiri & tolak partner_id lain", async () => {
    const bahariCookie = await loginCookie(app, "bahari@avisa.demo");

    // Tanpa partner_id → tersimpan atas nama bahari
    const okRes = await app.handle(
      new Request("http://localhost/api/demands", {
        method: "POST",
        headers: { cookie: bahariCookie, "content-type": "application/json" },
        body: JSON.stringify({
          species: null,
          grade: "A",
          kg_per_day: 60,
          max_price_per_kg: 32000,
          active: true,
        }),
      }),
    );
    expect(okRes.status).toBe(200);
    const okBody = (await okRes.json()) as { data: { demand: { partner_id: string } } };
    expect(okBody.data.demand.partner_id).toBe("partner-resto-bahari");

    // Mencoba mengubah demand mitra lain → 403 FORBIDDEN_ROLE
    const forbidRes = await app.handle(
      new Request("http://localhost/api/demands", {
        method: "POST",
        headers: { cookie: bahariCookie, "content-type": "application/json" },
        body: JSON.stringify({
          partner_id: "partner-resto-layar",
          species: null,
          grade: "A",
          kg_per_day: 10,
          max_price_per_kg: 25000,
          active: true,
        }),
      }),
    );
    expect(forbidRes.status).toBe(403);
    const forbidBody = (await forbidRes.json()) as { code: string };
    expect(forbidBody.code).toBe("FORBIDDEN_ROLE");
  });

  test("POST /api/demands memperbarui harga maksimum dan membersihkan duplikat species NULL", async () => {
    const db = getDb();
    await db.insert(partnerDemands).values({
      id: newId(),
      partnerId: "partner-resto-bahari",
      species: null,
      grade: "A",
      kgPerDay: 50,
      maxPricePerKg: 88000,
      active: true,
    });
    const bahariCookie = await loginCookie(app, "bahari@avisa.demo");
    const updateRes = await app.handle(
      new Request("http://localhost/api/demands", {
        method: "POST",
        headers: { cookie: bahariCookie, "content-type": "application/json" },
        body: JSON.stringify({
          species: null,
          grade: "A",
          kg_per_day: 55,
          max_price_per_kg: 31000,
          active: true,
        }),
      }),
    );
    expect(updateRes.status).toBe(200);
    const listRes = await app.handle(
      new Request("http://localhost/api/demands", { headers: { cookie: bahariCookie } }),
    );
    const listBody = (await listRes.json()) as {
      data: {
        items: Array<{
          demand: { species: string | null; grade: string; max_price_per_kg: number };
        }>;
      };
    };
    const nullRows = listBody.data.items.filter(
      (r) => r.demand.species === null && r.demand.grade === "A",
    );
    expect(nullRows).toHaveLength(1);
    expect(nullRows[0]?.demand.max_price_per_kg).toBe(31000);
  });
});
