import {
  batches,
  confirmBatches,
  db,
  parseIntakeBatches,
  runPhase,
  type ScenarioCase,
} from "../harness";

const scenarioCase: ScenarioCase = {
  name: "1 intake angka kata",
  run: async () => {
    const text = "tuna lima belas kilo grade A es aman, cumi dua puluh kilo grade B";
    const phase = await runPhase(
      `Pelelang melapor: "${text}". Parse, bacakan ulang, pelelang menyetujui baca ulang itu, lalu konfirmasi batch-nya.`,
      [
        { label: "Parse intake angka kata", tool: "intake.parse" },
        { label: "Konfirmasi batch", tool: "intake.confirm" },
      ],
      ["intake.parse", "intake.confirm"],
      async () => {
        const rows = await db.select().from(batches);
        return (
          rows.some((b) => b.species === "tuna" && b.kg === 15) &&
          rows.some((b) => b.species === "cumi" && b.kg === 20)
        );
      },
      async () => {
        await confirmBatches(await parseIntakeBatches(text));
      },
    );
    return phase;
  },
};

export default scenarioCase;
