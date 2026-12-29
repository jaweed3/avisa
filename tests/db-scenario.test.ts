import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { closeDb, getDb, pingDb } from "../src/infra/db/client";
import { migrate } from "../src/infra/db/migrate";
import {
  approveAllocation,
  confirmBatches,
  planAllocation,
} from "../src/modules/allocation/service";
import { expireOffers, listOffers, respondOffer } from "../src/modules/offers/service";
import { dailyReport } from "../src/modules/reporting/service";
import { offers } from "../src/infra/db/schema";
import { seedPartners } from "../src/infra/db/seed";

const dbUp = await pingDb();

describe.skipIf(!dbUp)("skenario emas lawan database", () => {
  test("demo end to end: nego dalam batas, diam kedaluwarsa, redistribusi, semua terdeal", async () => {
    await migrate();
    await seedPartners();
    const db = getDb();
    for (const table of [
      "agent_trace",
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
    const batches = await confirmBatches([
      { species: "tongkol", kg: 120, grade: "A", ice: "menipis" },
      { species: "cakalang", kg: 45, grade: "B", ice: "menipis" },
    ]);
    const plan = await planAllocation(batches.map((b) => b.id));
    expect(plan.items.reduce((s, i) => s + i.kg, 0)).toBe(165);
    expect(plan.items.find((i) => i.partnerId === "partner-pengolah-pindang")?.kg).toBe(45);

    await approveAllocation(plan.id);
    const sent = await listOffers();
    const pasar = sent.find((o) => o.partnerId === "partner-pasar-segar");
    const layar = sent.find((o) => o.partnerId === "partner-resto-layar");
    const bahari = sent.find((o) => o.partnerId === "partner-resto-bahari");
    const pengolah = sent.find((o) => o.partnerId === "partner-pengolah-pindang");
    if (!pasar || !layar || !bahari || !pengolah) throw new Error("offer kurang");

    const nego = await respondOffer(pasar.id, { action: "negotiate", pricePerKg: 27000 });
    if (nego.status !== "accepted") throw new Error("nego dalam batas izin harus jadi deal");
    expect(nego.deal.status).toBe("locked");

    await db
      .update(offers)
      .set({ deadlineAt: new Date(Date.now() - 1000) })
      .where(eq(offers.id, layar.id));
    const expired = await expireOffers();
    expect(expired[0]?.redistributed?.partnerName).toBe("Pasar Subuh");

    await respondOffer(bahari.id, { action: "accept" });
    await respondOffer(pengolah.id, { action: "accept" });
    const redistributed = expired[0]?.redistributed;
    if (redistributed) await respondOffer(redistributed.id, { action: "accept" });

    const report = await dailyReport();
    expect(report.dealtKg).toBe(165);
    expect(report.unallocatedKg).toBe(0);
    await closeDb();
  });

  test("dua accept bersamaan tidak melebihi stok batch", async () => {
    await migrate();
    await seedPartners();
    const db = getDb();
    for (const table of ["deals", "offers", "allocation_lines", "allocations", "batches"]) {
      await db.execute(`DELETE FROM ${table}` as never);
    }
    const batches = await confirmBatches([{ species: "tongkol", kg: 60, grade: "A", ice: "aman" }]);
    const plan = await planAllocation(batches.map((b) => b.id));
    await approveAllocation(plan.id);
    const sent = await listOffers();
    const first = sent[0];
    if (!first) throw new Error("offer kosong");
    // Accept yang sama dua kali bersamaan: satu menang, satu ditolak state machine/stok.
    const results = await Promise.allSettled([
      respondOffer(first.id, { action: "accept" }),
      respondOffer(first.id, { action: "accept" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const report = await dailyReport();
    expect(report.dealtKg).toBeLessThanOrEqual(60);
    await closeDb();
  });
});
