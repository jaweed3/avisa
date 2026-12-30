import { beforeEach, describe, expect, test } from "bun:test";
import { createApp } from "../src/app";
import { getDb, pingDb } from "../src/db/client";
import { migrate } from "../src/db/migrate";
import {
  allocationLines,
  allocations,
  batches,
  deals,
  events,
  offers,
  outbox,
} from "../src/db/schema";
import { seedPartners } from "../src/db/seed";
import {
  approveAllocation,
  confirmBatches,
  planAllocation,
} from "../src/modules/allocation/service";
import { loginCookie } from "./helpers/auth";

const dbUp = await pingDb();

async function resetDomain() {
  await migrate();
  const db = getDb();
  for (const t of [outbox, deals, offers, allocationLines, allocations, batches, events]) {
    await db.delete(t);
  }
  await seedPartners();
}

describe("proteksi autentikasi route", () => {
  const app = createApp();

  test("GET /api/health tetap publik", async () => {
    const res = await app.handle(new Request("http://localhost/api/health"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  test("endpoint operasional menolak akses tanpa session cookie (401)", async () => {
    const endpoints = [
      "/api/partners",
      "/api/supply",
      "/api/demands",
      "/api/allocations",
      "/api/offers",
      "/api/deals",
      "/api/reports/daily",
      "/api/agent/trace",
    ];
    for (const path of endpoints) {
      const res = await app.handle(new Request(`http://localhost${path}`));
      expect(res.status).toBe(401);
    }
  });
});

describe.skipIf(!dbUp)("RBAC dan endpoint alokasi", () => {
  const app = createApp();
  beforeEach(resetDomain);

  test("mitra ditolak di endpoint pelelang dan tidak bisa mengintip alokasi atau laporan", async () => {
    const mitraCookie = await loginCookie(app, "bahari@avisa.demo");
    for (const path of [
      "/api/supply",
      "/api/allocations",
      "/api/deals",
      "/api/reports/daily",
      "/api/agent/trace",
    ]) {
      const res = await app.handle(
        new Request(`http://localhost${path}`, { headers: { cookie: mitraCookie } }),
      );
      expect(res.status).toBe(403);
    }
  });

  test("GET /api/allocations mengembalikan detail enriched untuk pelelang dan memfilter offer mitra", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const mitraCookie = await loginCookie(app, "bahari@avisa.demo");

    const [batch] = await confirmBatches([
      { species: "tongkol", kg: 100, grade: "A", ice: "aman" },
    ]);
    if (!batch) throw new Error("batch kosong");
    const plan = await planAllocation([batch.id]);

    const listRes = await app.handle(
      new Request("http://localhost/api/allocations", { headers: { cookie: pelelangCookie } }),
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      items: Array<{ id: string; items: Array<{ partnerName: string; species: string | null }> }>;
    };
    expect(listBody.items[0]?.id).toBe(plan.id);
    expect(
      listBody.items[0]?.items.some(
        (line) => line.partnerName === "Resto Bahari" && line.species === "tongkol",
      ),
    ).toBe(true);

    await approveAllocation(plan.id);

    const mitraOffersRes = await app.handle(
      new Request("http://localhost/api/offers?partnerId=partner-resto-layar", {
        headers: { cookie: mitraCookie },
      }),
    );
    expect(mitraOffersRes.status).toBe(200);
    const mitraOffers = (await mitraOffersRes.json()) as Array<{ partnerId: string }>;
    expect(mitraOffers.length).toBeGreaterThan(0);
    expect(mitraOffers.every((offer) => offer.partnerId === "partner-resto-bahari")).toBe(true);
  });
});
