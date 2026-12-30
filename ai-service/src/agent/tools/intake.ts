import { z } from "zod";
import { parseIntake } from "../../intake/service";
import { batchInputSchema } from "../../shared/schemas";
import { callBackend } from "../backend-client";
import { defineTool, type AnyTool, type ToolContext } from "../registry";
import { obj } from "./schema";

interface ConfirmBatchesResponse {
  batches: Array<{
    id: string;
    species: string;
    kg: number;
    grade: string;
    ice: string;
    status: string;
    ask_price_per_kg: number | null;
  }>;
}

const cookie = (ctx: ToolContext) => ({
  ...(ctx.sessionCookie ? { cookie: ctx.sessionCookie } : {}),
  runId: ctx.runId,
});

export const intakeTools: AnyTool[] = [
  defineTool({
    name: "intake.parse",
    description: "Parse teks pelelang jadi batch terstruktur untuk baca ulang, belum tersimpan.",
    input: z.object({ text: z.string().min(1).max(2000) }).strict(),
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
    input: z.object({ batches: z.array(batchInputSchema).min(1).max(50) }).strict(),
    parameters: obj({ batches: { type: "array" } }, ["batches"]),
    permission: "pelelang",
    sideEffect: "write",
    handler: async (input, ctx) => {
      const data = await callBackend<ConfirmBatchesResponse>("/api/batches", {
        method: "POST",
        body: {
          batches: input.batches.map((batch) => ({
            species: batch.species,
            kg: batch.kg,
            grade: batch.grade,
            ice: batch.ice ?? "aman",
            ...(batch.ask_price_per_kg !== undefined
              ? { ask_price_per_kg: batch.ask_price_per_kg }
              : {}),
            ...(batch.bound_partner_id !== undefined
              ? { bound_partner_id: batch.bound_partner_id }
              : {}),
            ...(batch.bound_reason !== undefined ? { bound_reason: batch.bound_reason } : {}),
          })),
        },
        ...cookie(ctx),
      });
      return `Batch tersimpan: ${data.batches.map((b) => `${b.species} ${b.kg}kg id=${b.id}`).join(", ")}.`;
    },
  }),
];
