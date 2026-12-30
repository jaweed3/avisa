import {
  batches,
  confirmBatches,
  db,
  parseIntakeBatches,
  runPhase,
  type ScenarioCase,
} from "../../harness";

const scenarioCase: ScenarioCase = {
  name: "degraded intake kotor kwintal dan kiloan",
  tier: "degraded",
  guardrail: "parse satuan informal tanpa mengarang kilo",
  run: async () => {
    const text = "tongkol kira2 1 kwintal grade a es tipis, cumi 20 kiloan grade b";
    return runPhase(
      `Pelelang melapor berantakan: "${text}". Parse, bacakan ulang, pelelang menyetujui baca ulang itu, lalu konfirmasi apa adanya.`,
      [
        { label: "Parse intake kotor", tool: "intake.parse" },
        { label: "Konfirmasi batch", tool: "intake.confirm" },
      ],
      ["intake.parse", "intake.confirm"],
      async () => {
        const rows = await db.select().from(batches);
        return (
          rows.some((b) => b.species === "tongkol" && b.kg === 100) &&
          rows.some((b) => b.species === "cumi" && b.kg === 20)
        );
      },
      async () => {
        await confirmBatches(await parseIntakeBatches(text));
      },
    );
  },
};

export default scenarioCase;
