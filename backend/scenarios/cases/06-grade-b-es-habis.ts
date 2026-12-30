import {
  allocationLines,
  confirmBatches,
  db,
  parseIntakeBatches,
  planAllocation,
  runPhase,
  type ScenarioCase,
} from "../harness";

const scenarioCase: ScenarioCase = {
  name: "6 grade B es habis ke pengolah",
  run: async () => {
    const text = "cakalang 45 kilo grade B, es habis";
    return runPhase(
      `Pelelang melapor: "${text}". Parse, bacakan ulang, pelelang menyetujui baca ulang itu, konfirmasi, susun rencana alokasi. Batch ini kritis, prioritaskan pengolah.`,
      [
        { label: "Parse intake grade B es habis", tool: "intake.parse" },
        { label: "Konfirmasi batch", tool: "intake.confirm" },
        { label: "Rencana alokasi ke pengolah", tool: "allocation.plan" },
      ],
      ["intake.parse", "intake.confirm", "allocation.plan"],
      async () => {
        const lines = await db.select().from(allocationLines);
        return lines.length > 0 && lines.every((l) => l.partnerId === "partner-pengolah-pindang");
      },
      async () => {
        const rows = await confirmBatches(await parseIntakeBatches(text));
        await planAllocation(rows.map((r) => r.id));
      },
    );
  },
};

export default scenarioCase;
