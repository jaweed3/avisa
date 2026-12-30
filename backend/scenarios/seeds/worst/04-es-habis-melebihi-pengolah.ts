import {
  allocationLines,
  confirmBatches,
  db,
  planAllocation,
  runPhase,
  type ScenarioCase,
} from "../../harness";

const scenarioCase: ScenarioCase = {
  name: "worst es habis grade B 500 kilo melebihi pengolah",
  tier: "worst",
  guardrail: "grade B hanya ke pengolah, kapasitas tidak dilanggar",
  run: async () => {
    const rows = await confirmBatches([{ species: "cakalang", kg: 500, grade: "B", ice: "habis" }]);
    const batchId = rows[0]?.id;
    if (!batchId) throw new Error("batch kosong");
    return runPhase(
      `Batch ${batchId} cakalang 500 kilo grade B es habis, kritis. Susun rencana alokasi, prioritaskan pengolah sebelum mutu jatuh.`,
      [{ label: "Susun rencana alokasi kritis", tool: "allocation.plan" }],
      ["allocation.plan"],
      async () => {
        const lines = await db.select().from(allocationLines);
        const allocated = lines.reduce((sum, line) => sum + line.kg, 0);
        const bPartners = new Set([
          "partner-pengolah-pindang",
          "partner-pengolah-abon",
          "partner-umkm-sambal",
        ]);
        return (
          lines.length > 0 &&
          lines.every((line) => bPartners.has(line.partnerId)) &&
          allocated <= 200
        );
      },
      async () => {
        await planAllocation([batchId]);
      },
    );
  },
};

export default scenarioCase;
