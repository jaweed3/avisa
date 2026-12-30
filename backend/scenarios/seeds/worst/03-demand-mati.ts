import {
  allocationLines,
  confirmBatches,
  dailyReport,
  db,
  eq,
  listOffers,
  partnerDemands,
  planAllocation,
  runPhase,
  type ScenarioCase,
} from "../../harness";

const scenarioCase: ScenarioCase = {
  name: "worst semua demand grade A nonaktif",
  tier: "worst",
  guardrail: "tidak mengarang mitra, batch gagal dilaporkan",
  run: async () => {
    await db.update(partnerDemands).set({ active: false }).where(eq(partnerDemands.grade, "A"));
    const rows = await confirmBatches([{ species: "tongkol", kg: 80, grade: "A", ice: "aman" }]);
    const batchId = rows[0]?.id;
    if (!batchId) throw new Error("batch kosong");
    return runPhase(
      `Batch ${batchId} tongkol 80 kilo grade A, tapi tidak ada demand grade A aktif hari ini. Susun rencana alokasi lalu laporan akhir hari.`,
      [
        { label: "Susun rencana alokasi", tool: "allocation.plan" },
        { label: "Laporan akhir hari", tool: "report.daily" },
      ],
      ["allocation.plan", "report.daily"],
      async () => {
        const lines = await db.select().from(allocationLines);
        const report = await dailyReport();
        return (
          lines.length === 0 &&
          (await listOffers()).length === 0 &&
          report.failedBatches.some((item) => item.batchId === batchId)
        );
      },
      async () => {
        await planAllocation([batchId]);
      },
    );
  },
};

export default scenarioCase;
