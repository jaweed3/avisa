import { z } from "zod";
import { parseIntake } from "../../intake/service";
import { ValidationError } from "../../shared/errors";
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
      const readback = result.batches
        .map((b) => `${b.species} ${b.kg} kilo grade ${b.grade} es ${b.ice ?? "aman"}`)
        .join(", ");
      return (
        `Baca ulang untuk pelelang: ${readback}. ` +
        `Terbaca ${result.batches.length} batch (${result.source}): ${JSON.stringify(result.batches)}. ` +
        `${result.warnings.join(" ")} ` +
        "Jangan konfirmasi sebelum pelelang menyetujui baca ulang ini."
      );
    },
  }),
  defineTool({
    name: "intake.confirm",
    description:
      "Simpan batch hanya sesudah pelelang menyetujui baca ulang angka dan jenis ikan. " +
      "readback_confirmed wajib true dan hanya boleh true kalau persetujuan itu eksplisit di goal.",
    input: z
      .object({
        batches: z.array(batchInputSchema).min(1).max(50),
        readback_confirmed: z.boolean(),
      })
      .strict(),
    parameters: obj(
      {
        batches: {
          type: "array",
          items: {
            type: "object",
            properties: {
              species: { type: "string" },
              kg: { type: "number" },
              grade: { type: "string", enum: ["A", "B"] },
              ice: { type: "string", enum: ["aman", "menipis", "habis"] },
              ask_price_per_kg: { type: "integer" },
              bound_partner_id: { type: "string" },
              bound_reason: { type: "string", enum: ["utang", "langganan"] },
            },
            required: ["species", "kg", "grade"],
          },
        },
        readback_confirmed: { type: "boolean" },
      },
      ["batches", "readback_confirmed"],
    ),
    permission: "pelelang",
    sideEffect: "write",
    handler: async (input, ctx) => {
      if (!input.readback_confirmed) {
        // Error domain, bukan Error biasa: loop mengembalikannya ke model sebagai
        // umpan balik supaya agent menampilkan baca ulang, bukan menggugurkan run.
        throw new ValidationError(
          "Baca ulang belum disetujui pelelang. Tampilkan baca ulang dari intake.parse dan tunggu persetujuan eksplisit.",
          "READBACK_NOT_CONFIRMED",
        );
      }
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
