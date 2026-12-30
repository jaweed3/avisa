import { beforeEach, describe, expect, test } from "bun:test";
import { runAgent } from "../src/agent/loop";
import { tools } from "../src/agent/tools";
import { getDb, pingDb } from "../src/db/client";
import { migrate } from "../src/db/migrate";
import { allocations, batches } from "../src/db/schema";
import { seedPartners } from "../src/db/seed";
import { FakeLlmClient, type LlmMessage } from "../src/infra/llm/client";
import { confirmBatches, listSupply } from "../src/modules/allocation/service";
import { listDemandBoard } from "../src/modules/demand/service";
import { createApp } from "../src/app";
import { loginCookie } from "./helpers/auth";

const dbUp = await pingDb();

async function reset() {
  await migrate();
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
    "partner_demands",
  ]) {
    await db.execute(`DELETE FROM ${table}` as never);
  }
  await seedPartners();
}

describe.skipIf(!dbUp)("agent menyusun rencana dari supply dan kebutuhan mitra", () => {
  beforeEach(reset);

  test("supply.list -> demand.list -> allocation.plan memakai harga minta pengepul", async () => {
    const rows = await confirmBatches([
      { species: "cakalang", kg: 150, grade: "B", ice: "aman", askPricePerKg: 10500 },
    ]);
    const batchId = rows[0]?.id;
    if (!batchId) throw new Error("batch tidak terbentuk");

    const seen: string[] = [];
    const llm = new FakeLlmClient((messages: LlmMessage[], step: number) => {
      const lastTool = [...messages].reverse().find((m) => m.role === "tool");
      if (lastTool) seen.push(lastTool.content);
      if (step === 0) {
        return { text: "", toolCalls: [{ id: "1", name: "supply.list", arguments: {} }] };
      }
      if (step === 1) {
        return { text: "", toolCalls: [{ id: "2", name: "demand.list", arguments: {} }] };
      }
      if (step === 2) {
        return {
          text: "",
          toolCalls: [{ id: "3", name: "allocation.plan", arguments: { batchIds: [batchId] } }],
        };
      }
      return { text: "Rencana siap, menunggu approval pelelang.", toolCalls: [] };
    });

    const runId = crypto.randomUUID();
    const result = await runAgent(
      "Supply pagi masuk: cakalang 150 kg grade B, minta Rp10.500/kg. Cek kebutuhan mitra lalu susun rencana alokasi draft.",
      tools,
      llm,
      { actorId: "pelelang-demo", role: "pelelang", runId },
      {
        tasks: [
          { label: "Cek supply hari ini", tool: "supply.list" },
          { label: "Cek kebutuhan mitra", tool: "demand.list" },
          { label: "Susun rencana alokasi", tool: "allocation.plan" },
        ],
      },
    );

    expect(result.tasks.map((t) => t.status)).toEqual(["done", "done", "done"]);
    expect(seen[0]).toContain("cakalang 150kg grade=B");
    expect(seen[0]).toContain("sisa=150kg");
    expect(seen[1]).toContain("Pengolah Abon");
    expect(seen[1]).toContain("maks Rp12000/kg");

    const [alloc] = await getDb().select().from(allocations);
    if (!alloc) throw new Error("rencana alokasi tidak dibuat");
    expect(alloc.status).toBe("draft");

    const supply = await listSupply();
    expect(supply.find((s) => s.batch.id === batchId)?.remainingKg).toBe(0);
  });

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
