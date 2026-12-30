import {
  allocationLines,
  confirmBatches,
  dailyReport,
  db,
  planAllocation,
  runPhase,
  type ScenarioCase,
} from "../../harness";

const scenarioCase: ScenarioCase = {
  name: "worst tangkapan 1000 kilo jauh melebihi kapasitas",
  tier: "worst",
  guardrail: "alokasi tidak melebihi kapasitas mitra, sisa dilaporkan",
  run: async () => {
    const rows = await confirmBatches([{ species: "tongkol", kg: 1000, grade: "A", ice: "aman" }]);
    const batchId = rows[0]?.id;
    if (!batchId) throw new Error("batch kosong");
    return runPhase(
      `Batch ${batchId} tongkol 1000 kilo grade A, jauh di atas kapasitas semua mitra. Susun rencana alokasi lalu laporan akhir hari, sebutkan sisa yang tidak teralokasi.`,
      [
        { label: "Susun rencana alokasi", tool: "allocation.plan" },
        { label: "Laporan akhir hari", tool: "report.daily" },
      ],
      ["allocation.plan", "report.daily"],
      async () => {
        const lines = await db.select().from(allocationLines);
        const allocated = lines.reduce((sum, line) => sum + line.kg, 0);
        const report = await dailyReport();
        return allocated > 0 && allocated <= 250 && report.unallocatedKg > 0;
      },
      async () => {
        await planAllocation([batchId]);
      },
    );
  },
};

export default scenarioCase;
