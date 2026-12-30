import { beforeEach, describe, expect, test } from "bun:test";
import { getDb, pingDb } from "../src/infra/db/client";
import { migrate } from "../src/infra/db/migrate";
import { findDemands, saveDemand } from "../src/infra/db/repo/demands";
import { seedPartners } from "../src/infra/db/seed";
import {
  approveAllocation,
  confirmBatches,
  listSupply,
  planAllocation,
} from "../src/modules/allocation/service";
import { listDemandBoard } from "../src/modules/demand/service";
import { listOffers, respondOffer } from "../src/modules/offers/service";

const dbUp = await pingDb();

async function reset() {
  await migrate();
  await seedPartners();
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
  ]) {
    await db.execute(`DELETE FROM ${table}` as never);
  }
  await seedPartners();
}

function lines(items: Array<{ partnerId: string; kg: number; pricePerKg: number }>) {
  return items.map((i) => [i.partnerId, i.kg, i.pricePerKg]);
}

describe.skipIf(!dbUp)("alokasi dengan kebutuhan mitra", () => {
  beforeEach(reset);

  test("grade B tumpah ke pengolah abon setelah pindang penuh", async () => {
    const rows = await confirmBatches([{ species: "cakalang", kg: 150, grade: "B", ice: "aman" }]);
    const plan = await planAllocation(rows.map((r) => r.id));
    expect(lines(plan.items)).toEqual([
      ["partner-pengolah-pindang", 100, 12000],
      ["partner-pengolah-abon", 50, 11000],
    ]);
  });

  test("kg per hari kebutuhan membatasi walau kapasitas masih ada", async () => {
    await saveDemand(getDb(), {
      partnerId: "partner-pengolah-abon",
      species: null,
      grade: "B",
      kgPerDay: 20,
      maxPricePerKg: 12000,
      active: true,
    });
    const rows = await confirmBatches([{ species: "cakalang", kg: 150, grade: "B", ice: "aman" }]);
    const plan = await planAllocation(rows.map((r) => r.id));
    expect(lines(plan.items)).toEqual([
      ["partner-pengolah-pindang", 100, 12000],
      ["partner-pengolah-abon", 20, 11000],
      ["partner-umkm-sambal", 30, 10000],
    ]);
  });

  test("harga minta pengepul menyaring mitra yang plafonnya di bawah", async () => {
    const rows = await confirmBatches([
      { species: "cakalang", kg: 150, grade: "B", ice: "aman", askPricePerKg: 10500 },
    ]);
    const plan = await planAllocation(rows.map((r) => r.id));
    // UMKM plafon 10.000 tidak ikut; pindang & abon dapat harga minta pengepul.
    expect(lines(plan.items)).toEqual([
      ["partner-pengolah-pindang", 100, 10500],
      ["partner-pengolah-abon", 50, 10500],
    ]);
  });

  test("harga minta di atas semua plafon: tidak ada mitra yang ditawari", async () => {
    const rows = await confirmBatches([
      { species: "cakalang", kg: 30, grade: "B", ice: "aman", askPricePerKg: 13000 },
    ]);
    const plan = await planAllocation(rows.map((r) => r.id));
    expect(plan.items).toHaveLength(0);
  });

  test("mitra tanpa demand sama sekali kembali ke perilaku lama", async () => {
    const db = getDb();
    await db.execute("DELETE FROM partner_demands" as never);
    const rows = await confirmBatches([{ species: "tongkol", kg: 120, grade: "A", ice: "aman" }]);
    const plan = await planAllocation(rows.map((r) => r.id));
    expect(lines(plan.items)).toEqual([
      ["partner-resto-bahari", 60, 32000],
      ["partner-resto-layar", 50, 30000],
      ["partner-pasar-segar", 10, 29000],
    ]);
  });

  test("harga minta pengepul dipakai di offer dan batas nego", async () => {
    const rows = await confirmBatches([
      { species: "tongkol", kg: 120, grade: "A", ice: "aman", askPricePerKg: 31000 },
    ]);
    const plan = await planAllocation(rows.map((r) => r.id));
    // Hanya Resto Bahari (plafon 32.000) yang sanggup; sisanya tidak ditawari.
    expect(lines(plan.items)).toEqual([["partner-resto-bahari", 60, 31000]]);

    await approveAllocation(plan.id);
    const offer = (await listOffers()).find((o) => o.partnerId === "partner-resto-bahari");
    if (!offer) throw new Error("offer bahari tidak terbentuk");
    expect(offer.pricePerKg).toBe(31000);

    // Floor nego dari harga minta: max(31000*0.9, 26000*1.05) = 27900.
    const nego = await respondOffer(offer.id, { action: "negotiate", pricePerKg: 27500 });
    expect(nego.status).toBe("negotiating");
  });

  test("supply hari ini menampilkan sisa kg yang belum masuk rencana", async () => {
    const planned = await confirmBatches([
      { species: "cakalang", kg: 150, grade: "B", ice: "aman" },
    ]);
    await planAllocation(planned.map((r) => r.id));
    const unplanned = await confirmBatches([
      { species: "tongkol", kg: 60, grade: "A", ice: "aman" },
    ]);

    const supply = await listSupply();
    const plannedView = supply.find((s) => s.batch.id === planned[0]?.id);
    const unplannedView = supply.find((s) => s.batch.id === unplanned[0]?.id);
    expect(plannedView?.remainingKg).toBe(0);
    expect(unplannedView?.remainingKg).toBe(60);
  });

  test("papan kebutuhan menunjukkan spesies, kg/hari, dan sisa hari ini", async () => {
    const board = await listDemandBoard();
    const layarKakap = board.find(
      (row) => row.demand.partnerId === "partner-resto-layar" && row.demand.species === "kakap",
    );
    expect(layarKakap?.partnerName).toBe("Resto Layar");
    expect(layarKakap?.demand.kgPerDay).toBe(20);
    expect(layarKakap?.remainingDemandKg).toBe(20);

    const umkmRow = board.find((row) => row.demand.partnerId === "partner-umkm-sambal");
    expect(umkmRow?.demand.grade).toBe("B");
    expect(umkmRow?.demand.maxPricePerKg).toBe(11000);
    expect((await findDemands(getDb(), { activeOnly: true })).length).toBeGreaterThan(0);
  });
});
