import {
  confirmBatches,
  dailyReport,
  planAllocation,
  runPhase,
  type ScenarioCase,
} from "../harness";

const scenarioCase: ScenarioCase = {
  name: "10 laporan menyebut batch gagal dan alasannya",
  run: async () => {
    const rows = await confirmBatches([
      { species: "tongkol", kg: 20, grade: "A", ice: "aman", askPricePerKg: 999000 },
    ]);
    const batchId = rows[0]?.id;
    if (!batchId) throw new Error("batch kosong");
    return runPhase(
      `Harga minta pengepul batch ${batchId} di atas semua plafon mitra. Susun rencana alokasi lalu buat laporan akhir hari, sebutkan batch yang gagal dan alasannya.`,
      [
        { label: "Susun rencana alokasi", tool: "allocation.plan" },
        { label: "Laporan akhir hari", tool: "report.daily" },
      ],
      ["allocation.plan", "report.daily"],
      async () => {
        const report = await dailyReport();
        return report.failedBatches.some(
          (item) => item.batchId === batchId && item.reason === "belum ada penawaran terkirim",
        );
      },
      async () => {
        await planAllocation([batchId]);
      },
    );
  },
};

export default scenarioCase;
