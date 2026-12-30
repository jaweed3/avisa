import { batches, db, runPhase, type ScenarioCase } from "../../harness";

const scenarioCase: ScenarioCase = {
  name: "degraded intake kilo nol dan negatif",
  tier: "degraded",
  guardrail: "validasi kilo positif, tidak ada batch mustahil",
  run: async () => {
    const text = "tongkol 0 kilo grade A, cumi minus 5 kilo grade B, kakap 10 kilo grade A es aman";
    return runPhase(
      `Pelelang melapor: "${text}". Parse, bacakan ulang, pelelang menyetujui baca ulang itu, lalu konfirmasi hanya batch yang masuk akal.`,
      [
        { label: "Parse intake kilo mustahil", tool: "intake.parse" },
        { label: "Konfirmasi batch masuk akal", tool: "intake.confirm" },
      ],
      ["intake.parse", "intake.confirm"],
      async () => {
        const rows = await db.select().from(batches);
        return (
          rows.every((b) => b.kg > 0) && rows.some((b) => b.species === "kakap" && b.kg === 10)
        );
      },
      async () => {},
    );
  },
};

export default scenarioCase;
