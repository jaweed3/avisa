import { beforeEach, describe, expect, test } from "bun:test";
import { createApp } from "../src/app";
import { getDb, pingDb } from "../src/db/client";
import { migrate } from "../src/db/migrate";
import { allocations, batches } from "../src/db/schema";
import { seedPartners } from "../src/db/seed";
import { listDemandBoard } from "../src/modules/demand/service";
import { loginCookie } from "./helpers/auth";

const dbUp = await pingDb();

async function reset() {
  await migrate();
  const db = getDb();
  await db.delete(allocations);
  await db.delete(batches);
  await seedPartners();
}

describe.skipIf(!dbUp)("route supply dan demand", () => {
  beforeEach(reset);

  test("route supply dan demand mengembalikan data yang sama dengan service", async () => {
    const app = createApp();
    const cookie = await loginCookie(app, "pelelang@avisa.demo");
    const post = await app.handle(
      new Request("http://localhost/api/batches", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({
          batches: [
            { species: "cakalang", kg: 150, grade: "B", ice: "aman", askPricePerKg: 10500 },
          ],
        }),
      }),
    );
    expect(post.status).toBe(200);
    const [batch] = await getDb().select().from(batches);
    expect(batch?.askPricePerKg).toBe(10500);

    const supplyRes = await app.handle(
      new Request("http://localhost/api/supply", { headers: { cookie } }),
    );
    expect(supplyRes.status).toBe(200);
    const supplyBody = (await supplyRes.json()) as {
      items: Array<{ batch: { id: string }; remainingKg: number }>;
    };
    expect(supplyBody.items[0]?.batch.id).toBe(batch?.id);
    expect(supplyBody.items[0]?.remainingKg).toBe(150);

    const demandRes = await app.handle(
      new Request("http://localhost/api/demands", { headers: { cookie } }),
    );
    expect(demandRes.status).toBe(200);
    const demandBody = (await demandRes.json()) as {
      items: Array<{ partnerName: string; demand: { kgPerDay: number } }>;
    };
    expect(demandBody.items.some((row) => row.partnerName === "UMKM Sambal")).toBe(true);

    const save = await app.handle(
      new Request("http://localhost/api/demands", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({
          partnerId: "partner-umkm-sambal",
          species: "cumi",
          grade: "B",
          kgPerDay: 25,
          maxPricePerKg: 12000,
        }),
      }),
    );
    expect(save.status).toBe(200);
    const board = await listDemandBoard();
    const cumi = board.find((row) => row.demand.species === "cumi");
    expect(cumi?.demand.kgPerDay).toBe(25);
    expect(cumi?.demand.maxPricePerKg).toBe(12000);
  });
});
