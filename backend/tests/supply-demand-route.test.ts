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

describe.skipIf(!dbUp)("route supply dan demand (envelope v1)", () => {
  beforeEach(reset);

  test("route supply dan demand mengembalikan data snake_case dan kesegaran domain", async () => {
    const app = createApp();
    const cookie = await loginCookie(app, "pelelang@avisa.demo");
    const post = await app.handle(
      new Request("http://localhost/api/batches", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({
          batches: [
            { species: "cakalang", kg: 150, grade: "B", ice: "aman", ask_price_per_kg: 10500 },
          ],
        }),
      }),
    );
    expect(post.status).toBe(201);
    const [batch] = await getDb().select().from(batches);
    expect(batch?.askPricePerKg).toBe(10500);

    const supplyRes = await app.handle(
      new Request("http://localhost/api/supply", { headers: { cookie } }),
    );
    expect(supplyRes.status).toBe(200);
    const supplyBody = (await supplyRes.json()) as {
      success: boolean;
      data: {
        items: Array<{
          batch: { id: string };
          remaining_kg: number;
          freshness_minutes_left: number;
          urgency: string;
        }>;
      };
    };
    expect(supplyBody.success).toBe(true);
    expect(supplyBody.data.items[0]?.batch.id).toBe(batch?.id);
    expect(supplyBody.data.items[0]?.remaining_kg).toBe(150);
    expect(supplyBody.data.items[0]?.freshness_minutes_left).toBeGreaterThan(0);
    expect(supplyBody.data.items[0]?.urgency).toBe("aman");

    const demandRes = await app.handle(
      new Request("http://localhost/api/demands", { headers: { cookie } }),
    );
    expect(demandRes.status).toBe(200);
    const demandBody = (await demandRes.json()) as {
      success: boolean;
      data: { items: Array<{ partner_name: string; demand: { kg_per_day: number } }> };
    };
    expect(demandBody.success).toBe(true);
    expect(demandBody.data.items.some((row) => row.partner_name === "UMKM Sambal")).toBe(true);

    const save = await app.handle(
      new Request("http://localhost/api/demands", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({
          partner_id: "partner-umkm-sambal",
          species: "cumi",
          grade: "B",
          kg_per_day: 25,
          max_price_per_kg: 12000,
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
