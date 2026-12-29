import { beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { getDb, pingDb } from "../src/infra/db/client";
import { migrate } from "../src/infra/db/migrate";
import { offers, partners } from "../src/infra/db/schema";
import { SEED_PARTNERS, seedPartners } from "../src/infra/db/seed";
import {
  approveAllocation,
  confirmBatches,
  planAllocation,
} from "../src/modules/allocation/service";
import { listOffers, respondOffer } from "../src/modules/offers/service";
import { jakartaDayRange } from "../src/modules/partners/capacity";
import { ConflictError } from "../src/shared/errors";

const dbUp = await pingDb();

async function reset() {
  await migrate();
  await seedPartners();
  const db = getDb();
  // seedPartners sengaja tidak menimpa kapasitas/nomor yang sudah diubah,
  // jadi reset test mengembalikan mitra demo ke nilai awal sendiri.
  for (const partner of SEED_PARTNERS) {
    await db
      .update(partners)
      .set({ ...partner, phone: null })
      .where(eq(partners.id, partner.id));
  }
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

async function planKg(kg: number) {
  const rows = await confirmBatches([{ species: "tongkol", kg, grade: "A", ice: "aman" }]);
  return planAllocation(rows.map((r) => r.id));
}

function kgFor(items: Array<{ partnerId: string; kg: number }>, partnerId: string) {
  return items.filter((i) => i.partnerId === partnerId).reduce((sum, i) => sum + i.kg, 0);
}

describe("batas hari kapasitas", () => {
  test("hari operasional mengikuti Asia/Jakarta", () => {
    // 2026-12-30 06:00 WIB = 2026-12-29 23:00 UTC.
    const range = jakartaDayRange(new Date("2026-12-29T23:00:00.000Z"));
    expect(range.start.toISOString()).toBe("2026-12-29T17:00:00.000Z");
    expect(range.end.toISOString()).toBe("2026-12-30T17:00:00.000Z");
  });
});

describe.skipIf(!dbUp)("kapasitas mitra lintas alokasi", () => {
  beforeEach(reset);

  test("deal yang memenuhi kapasitas tidak dialokasikan lagi di rencana berikutnya", async () => {
    const first = await planKg(60);
    expect(kgFor(first.items, "partner-resto-bahari")).toBe(60);
    await approveAllocation(first.id);
    const bahari = (await listOffers()).find((o) => o.partnerId === "partner-resto-bahari");
    if (!bahari) throw new Error("offer Bahari kosong");
    await respondOffer(bahari.id, { action: "accept" });

    const second = await planKg(10);
    expect(kgFor(second.items, "partner-resto-bahari")).toBe(0);
    expect(kgFor(second.items, "partner-resto-layar")).toBe(10);
  });

  test("draft dan offer aktif ikut mereservasi kapasitas", async () => {
    const first = await planKg(120);
    expect(kgFor(first.items, "partner-resto-bahari")).toBe(60);
    expect(kgFor(first.items, "partner-resto-layar")).toBe(50);

    const whileDraft = await planKg(10);
    expect(kgFor(whileDraft.items, "partner-resto-bahari")).toBe(0);
    expect(kgFor(whileDraft.items, "partner-resto-layar")).toBe(0);
    expect(kgFor(whileDraft.items, "partner-pasar-segar")).toBe(10);

    await approveAllocation(first.id);
    const whileSent = await planKg(10);
    expect(kgFor(whileSent.items, "partner-resto-bahari")).toBe(0);
    expect(kgFor(whileSent.items, "partner-resto-layar")).toBe(0);
  });

  test("offer yang ditolak membebaskan kapasitas mitra itu", async () => {
    const first = await planKg(60);
    await approveAllocation(first.id);
    const bahari = (await listOffers()).find((o) => o.partnerId === "partner-resto-bahari");
    if (!bahari) throw new Error("offer Bahari kosong");
    await respondOffer(bahari.id, { action: "reject" });

    const second = await planKg(10);
    expect(kgFor(second.items, "partner-resto-bahari")).toBe(10);
  });

  test("dua rencana bersamaan tidak memakai sisa kapasitas yang sama", async () => {
    const rows = await confirmBatches([
      { species: "tongkol", kg: 60, grade: "A", ice: "aman" },
      { species: "tongkol", kg: 60, grade: "A", ice: "aman" },
    ]);
    const [firstId, secondId] = rows.map((r) => r.id);
    if (!firstId || !secondId) throw new Error("batch kosong");

    const [first, second] = await Promise.all([
      planAllocation([firstId]),
      planAllocation([secondId]),
    ]);
    const bahariTotal =
      kgFor(first.items, "partner-resto-bahari") + kgFor(second.items, "partner-resto-bahari");
    expect(bahariTotal).toBeLessThanOrEqual(60);
    expect(first.items.reduce((s, i) => s + i.kg, 0)).toBe(60);
    expect(second.items.reduce((s, i) => s + i.kg, 0)).toBe(60);
  });

  test("approve ditolak kalau kapasitas berubah setelah draft disusun", async () => {
    const plan = await planKg(60);
    await getDb()
      .update(partners)
      .set({ capacityKg: 30 })
      .where(eq(partners.id, "partner-resto-bahari"));

    await expect(approveAllocation(plan.id)).rejects.toBeInstanceOf(ConflictError);
    expect(await getDb().select().from(offers)).toHaveLength(0);
  });

  test("redistribusi melewati mitra yang penuh dari batch lain", async () => {
    const first = await planKg(110);
    await approveAllocation(first.id);
    const firstOffers = await listOffers();
    const bahari = firstOffers.find((o) => o.partnerId === "partner-resto-bahari");
    if (!bahari) throw new Error("offer Bahari kosong");
    await respondOffer(bahari.id, { action: "accept" });

    const second = await planKg(50);
    expect(kgFor(second.items, "partner-pasar-segar")).toBe(50);
    await approveAllocation(second.id);
    const pasar = (await listOffers()).find(
      (o) => o.allocationId === second.id && o.partnerId === "partner-pasar-segar",
    );
    if (!pasar) throw new Error("offer Pasar Segar kosong");

    const rejected = await respondOffer(pasar.id, { action: "reject" });
    if (rejected.status !== "rejected") throw new Error("offer harus ditolak");
    expect(rejected.redistributed?.partnerId).toBe("partner-pasar-subuh");
  });
});
