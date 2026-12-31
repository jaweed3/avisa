import { beforeEach, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { getDb, pingDb } from "../src/db/client";
import { migrate } from "../src/db/migrate";
import { findOutboxByDedupeKey } from "../src/db/repo/outbox";
import { batches, events } from "../src/db/schema";
import { seedPartners } from "../src/db/seed";
import { PELELANG_ID } from "../src/infra/whatsapp/mode";
import {
  approveAllocation,
  autoDowngradeStaleBatches,
  confirmBatches,
  planAllocation,
} from "../src/modules/allocation/service";
import { listOffers, respondOffer } from "../src/modules/offers/service";
import { runSchedulerTick } from "../src/workers/scheduler";

const dbUp = await pingDb();
const HOUR_MS = 60 * 60_000;

async function reset() {
  await migrate();
  await seedPartners();
  const db = getDb();
  for (const table of [
    "agent_trace",
    "agent_runs",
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
}

/** Mundurkan waktu masuk batch supaya jendela kesegarannya habis. */
async function backdateLanded(batchId: string, hoursAgo: number, now = new Date()): Promise<void> {
  await getDb().execute(
    sql`UPDATE batches SET landed_at = ${new Date(now.getTime() - hoursAgo * HOUR_MS)} WHERE id = ${batchId}`,
  );
}

describe.skipIf(!dbUp)("deteksi mutu jatuh otomatis (Adapt)", () => {
  beforeEach(reset);

  test("batch grade A yang kesegarannya habis turun ke B dan penawarannya dialihkan ke pengolah", async () => {
    const now = new Date();
    const rows = await confirmBatches([{ species: "tongkol", kg: 20, grade: "A", ice: "aman" }]);
    const plan = await planAllocation(rows.map((r) => r.id));
    await approveAllocation(plan.id);
    const before = await listOffers();
    expect(before.every((offer) => offer.partnerId.startsWith("partner-resto"))).toBe(true);

    const batchId = rows[0]?.id;
    if (!batchId) throw new Error("batch kosong");
    await backdateLanded(batchId, 8, now);

    const result = await autoDowngradeStaleBatches({ now });
    expect(result.downgraded).toEqual([batchId]);
    expect(result.skipped).toEqual([]);

    const db = getDb();
    const types = (await db.select().from(events)).map((row) => row.type);
    expect(types).toContain("batch.downgraded");
    expect(types).toContain("batch.auto_downgraded");

    const kabar = await findOutboxByDedupeKey(db, `auto-downgrade:${batchId}`);
    expect(kabar?.partnerId).toBe(PELELANG_ID);
    expect(kabar?.text).toContain("turun");
    expect(kabar?.text.toLowerCase()).toContain("grade");

    // Penawaran grade A kedaluwarsa, jatahnya pindah ke pengolah grade B.
    const after = await listOffers();
    const pengolah = after.filter((offer) => offer.partnerId.includes("pengolah"));
    expect(pengolah.length).toBeGreaterThan(0);
    expect(pengolah.every((offer) => offer.status === "sent")).toBe(true);
    expect(after.some((offer) => offer.status === "expired")).toBe(true);
  });

  test("batch yang masih segar tidak disentuh dan putaran kedua idempoten", async () => {
    const now = new Date();
    const rows = await confirmBatches([{ species: "tongkol", kg: 30, grade: "A", ice: "aman" }]);

    const fresh = await autoDowngradeStaleBatches({ now });
    expect(fresh.downgraded).toEqual([]);
    expect(fresh.skipped).toEqual([]);

    const batchId = rows[0]?.id;
    if (!batchId) throw new Error("batch kosong");
    await backdateLanded(batchId, 8, now);

    const first = await autoDowngradeStaleBatches({ now });
    expect(first.downgraded).toEqual([batchId]);
    const second = await autoDowngradeStaleBatches({ now });
    expect(second.downgraded).toEqual([]);
    expect(second.skipped).toEqual([]);
  });

  test("scheduler menjalankan deteksi mutu jatuh tanpa menunggu manusia", async () => {
    const now = new Date();
    const rows = await confirmBatches([{ species: "tongkol", kg: 15, grade: "A", ice: "aman" }]);
    const batchId = rows[0]?.id;
    if (!batchId) throw new Error("batch kosong");
    await backdateLanded(batchId, 8, now);

    const tick = await runSchedulerTick({
      now,
      autoDowngradeEnabled: true,
      dealHoldTimeoutMinutes: 0,
    });
    expect(tick.downgraded).toBe(1);
    expect((await getDb().select().from(batches)).find((b) => b.id === batchId)?.grade).toBe("B");
  });

  test("batch yang sudah punya deal terkunci dilewati: stoknya sudah terjual di harga grade A", async () => {
    const now = new Date();
    const rows = await confirmBatches([{ species: "tongkol", kg: 10, grade: "A", ice: "aman" }]);
    const plan = await planAllocation(rows.map((r) => r.id));
    await approveAllocation(plan.id);
    const offer = (await listOffers())[0];
    if (!offer) throw new Error("penawaran kosong");
    const accepted = await respondOffer(offer.id, { action: "accept" });
    expect(accepted.status).toBe("accepted");

    const batchId = rows[0]?.id;
    if (!batchId) throw new Error("batch kosong");
    await backdateLanded(batchId, 8, now);

    const result = await autoDowngradeStaleBatches({ now });
    expect(result.downgraded).toEqual([]);
    expect(result.skipped).toEqual([{ batchId, reason: "sudah ada deal terkunci" }]);
    const stored = (await getDb().select().from(batches)).find((b) => b.id === batchId);
    expect(stored?.grade).toBe("A");
  });

  test("bisa dimatikan dan dibatasi per putaran", async () => {
    const now = new Date();
    const rows = await confirmBatches([
      { species: "tongkol", kg: 10, grade: "A", ice: "aman" },
      { species: "tongkol", kg: 15, grade: "A", ice: "aman" },
    ]);
    for (const row of rows) await backdateLanded(row.id, 8, now);

    const off = await autoDowngradeStaleBatches({ now, enabled: false });
    expect(off.downgraded).toEqual([]);
    expect(off.skipped).toEqual([]);

    const limited = await autoDowngradeStaleBatches({ now, maxPerTick: 1 });
    expect(limited.downgraded).toHaveLength(1);
    expect(limited.skipped.some((item) => item.reason.includes("batas"))).toBe(true);

    const rest = await autoDowngradeStaleBatches({ now });
    expect(rest.downgraded).toHaveLength(1);
  });
});

describe.skipIf(!dbUp)("kabar rencana alokasi siap di-approve ke pelelang", () => {
  beforeEach(reset);

  test("planAllocation mengabari pelelang sekali lewat outbox", async () => {
    const rows = await confirmBatches([{ species: "tongkol", kg: 120, grade: "A", ice: "aman" }]);
    const plan = await planAllocation(rows.map((r) => r.id));

    const kabar = await findOutboxByDedupeKey(getDb(), `allocation-planned:${plan.id}`);
    expect(kabar?.partnerId).toBe(PELELANG_ID);
    expect(kabar?.text).toContain(plan.id);
    expect(kabar?.text.toLowerCase()).toContain("approve");
    expect(kabar?.text).toContain("Resto Bahari");
  });

  test("rencana kosong tetap dikabari apa adanya, bukan didiamkan", async () => {
    // Semua demand dinonaktifkan: tidak ada mitra cocok, rencana kosong.
    await getDb().execute(sql`UPDATE partner_demands SET active = 0`);
    const rows = await confirmBatches([{ species: "tongkol", kg: 40, grade: "A", ice: "aman" }]);
    const plan = await planAllocation(rows.map((r) => r.id));
    expect(plan.items).toHaveLength(0);

    const kabar = await findOutboxByDedupeKey(getDb(), `allocation-planned:${plan.id}`);
    expect(kabar?.partnerId).toBe(PELELANG_ID);
    expect(kabar?.text.toLowerCase()).toContain("kosong");
  });
});
