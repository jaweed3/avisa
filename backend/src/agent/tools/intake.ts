import { z } from "zod";
import { confirmBatches } from "../../modules/allocation/service";
import { parseIntake } from "../../modules/intake/service";
import { batchInputSchema } from "../../shared/schemas";
import { defineTool, type AnyTool } from "../registry";
import { obj } from "./schema";

export const intakeTools: AnyTool[] = [
  defineTool({
    name: "intake.parse",
    description: "Parse teks pelelang jadi batch terstruktur untuk baca ulang, belum tersimpan.",
    input: z.object({ text: z.string().min(1) }),
    parameters: obj({ text: { type: "string" } }, ["text"]),
    permission: "pelelang",
    sideEffect: "read",
    handler: async (input) => {
      const result = await parseIntake(input.text);
      return `Terbaca ${result.batches.length} batch (${result.source}): ${JSON.stringify(result.batches)}. ${result.warnings.join(" ")}`;
    },
  }),
  defineTool({
    name: "intake.confirm",
    description: "Simpan batch hasil koreksi pelelang.",
    input: z.object({ batches: z.array(batchInputSchema).min(1) }),
    parameters: obj({ batches: { type: "array" } }, ["batches"]),
    permission: "pelelang",
    sideEffect: "write",
    handler: async (input) => {
      const rows = await confirmBatches(
        input.batches.map((b) => ({
          ...b,
          ice: b.ice ?? "aman",
          askPricePerKg: b.askPricePerKg ?? undefined,
        })),
      );
      return `Batch tersimpan: ${rows.map((r) => `${r.species} ${r.kg}kg id=${r.id}`).join(", ")}.`;
    },
  }),
];
