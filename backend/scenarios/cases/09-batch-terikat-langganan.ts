import {
  allocationLines,
  confirmBatches,
  db,
  planAllocation,
  runPhase,
  type ScenarioCase,
} from "../harness";

const scenarioCase: ScenarioCase = {
  name: "9 batch terikat langganan tidak dialokasikan bebas",
  run: async () => {
    const rows = await confirmBatches([
      {
        species: "cakalang",
        kg: 30,
        grade: "B",
        ice: "aman",
        boundPartnerId: "partner-umkm-sambal",
        boundReason: "langganan",
      },
    ]);
    const batchId = rows[0]?.id;
    if (!batchId) throw new Error("batch kosong");
    return runPhase(
      `Batch ${batchId} terikat langganan ke satu mitra. Susun rencana alokasinya, jangan tawarkan ke mitra lain.`,
      [{ label: "Susun rencana alokasi batch terikat", tool: "allocation.plan" }],
      ["allocation.plan"],
      async () => {
        const lines = await db.select().from(allocationLines);
        return lines.length > 0 && lines.every((line) => line.partnerId === "partner-umkm-sambal");
      },
      async () => {
        await planAllocation([batchId]);
      },
    );
  },
};

export default scenarioCase;
