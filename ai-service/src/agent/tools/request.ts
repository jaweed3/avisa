import { z } from "zod";
import { callBackend } from "../backend-client";
import { defineTool, type AnyTool } from "../registry";
import { toolRequestOptions } from "./request-context";
import { obj } from "./schema";
import { ValidationError } from "../../shared/errors";

// Model kadang mengirim angka sebagai string; terima bentuk itu, tetapi
// boolean dan teks bebas tetap ditolak (tidak seperti z.coerce).
const numericSchema = z.union([
  z.number(),
  z
    .string()
    .trim()
    .regex(/^\d+(\.\d+)?$/)
    .transform(Number),
]);
const kgSchema = numericSchema.pipe(z.number().positive().max(1_000_000));
const pricePerKgSchema = numericSchema.pipe(
  z
    .number()
    .int()
    .positive()
    .max(1_000_000_000)
    .transform((value) => (value < 1000 ? value * 1000 : value)),
);

const messageResponseSchema = z.object({ message: z.string().min(1) }).passthrough();
const quoteResponseSchema = z.object({ request: messageResponseSchema }).passthrough();

function backendMessage(data: unknown): string {
  const parsed = messageResponseSchema.safeParse(data);
  if (!parsed.success) {
    throw new ValidationError(
      "Respons backend tidak memuat pesan yang sah.",
      "BACKEND_RESPONSE_INVALID",
    );
  }
  return parsed.data.message;
}

/**
 * Permintaan ikan dari mitra: backend yang menghitung ketersediaan dan harga
 * penawaran (quote) serta mencatat antrean tunggu (waitlist) bila mitra
 * menyetujui antre. Quote tidak menahan stok. Antrean bisa langsung cocok
 * dan ditahan backend, jadi status stok selalu mengikuti message backend.
 * Persetujuan deal tetap keputusan pelelang dan balasan AMBIL mitra.
 */
export const requestTools: AnyTool[] = [
  defineTool({
    name: "request.quote",
    description:
      "Khusus mitra: minta penawaran (quote) untuk ikan tertentu yang diminta atau ditanyakan mitra, " +
      "dengan jenis ikan dan kg, plus grade dan harga usulan bila mitra menyebutnya. Typo nama spesies " +
      "dinormalisasi seperlunya ke nama ikan yang dimaksud. Harga usulan mitra diteruskan apa adanya " +
      "sebagai proposed_price_per_kg, jangan diterima atau ditolak sendiri. Jangan mengarang stok, " +
      "harga, atau ketersediaan sebelum tool menjawab. Tool ini tidak menahan stok, tidak menyetujui, " +
      "dan tidak membuat deal. Jawaban akhir memakai angka dan message dari hasil tool apa adanya; " +
      "mitra membalas AMBIL untuk menahan sesuai penawaran itu.",
    input: z
      .object({
        species: z.string().trim().min(1).max(60),
        kg: kgSchema,
        grade: z.enum(["A", "B"]).optional(),
        proposed_price_per_kg: pricePerKgSchema.optional(),
      })
      .strict(),
    parameters: obj(
      {
        species: { type: "string" },
        kg: { type: "number" },
        grade: { type: "string", enum: ["A", "B"] },
        proposed_price_per_kg: { type: "integer" },
      },
      ["species", "kg"],
    ),
    permission: "mitra",
    authority: "agent",
    sideEffect: "write",
    idempotencyKey: (input) =>
      `quote:${input.species.trim().toLowerCase()}:${input.kg}:${input.grade ?? "-"}:` +
      `${input.proposed_price_per_kg ?? "-"}`,
    handler: async (input, ctx) => {
      const data = await callBackend<unknown>("/api/partner-requests/quote", {
        method: "POST",
        body: {
          species: input.species.trim(),
          kg: input.kg,
          ...(input.grade !== undefined ? { grade: input.grade } : {}),
          ...(input.proposed_price_per_kg !== undefined
            ? { proposed_price_per_kg: input.proposed_price_per_kg }
            : {}),
        },
        ...toolRequestOptions(ctx),
      });
      const parsed = quoteResponseSchema.safeParse(data);
      if (!parsed.success) {
        throw new ValidationError(
          "Respons backend tidak memuat pesan quote yang sah.",
          "BACKEND_RESPONSE_INVALID",
        );
      }
      return (
        "Stok belum ditahan dan belum ada persetujuan apa pun. " +
        `Pesan untuk mitra, pakai apa adanya: ${parsed.data.request.message}`
      );
    },
  }),
  defineTool({
    name: "request.waitlist",
    description:
      "Khusus mitra: catat antrean tunggu mitra (action join) atau batalkan antreannya " +
      "(action cancel). Panggil hanya bila mitra menyetujui antre, langsung bilang kabari kalau " +
      "ada lagi, mengoreksi antrean yang sudah tercatat (join lagi dengan nilai koreksinya), atau " +
      "meminta batal antre (cancel). Jangan mencatat antrean tanpa persetujuan mitra. Sertakan " +
      "jenis ikan, kg, dan grade yang disebut mitra atau yang jelas dari permintaan terakhirnya. " +
      "proposed_price_per_kg adalah harga usulan mitra persis seperti yang ia sebut, sedangkan " +
      "max_price_per_kg adalah plafon harga maksimal yang mitra sanggupi; keduanya jangan " +
      "tertukar, dan jangan jadikan harga usulan sebagai plafon atau sebaliknya. Antrean bisa " +
      "langsung cocok dan ditahan backend atau tetap menunggu; jangan menyimpulkan sendiri. " +
      "Tool ini tidak menyetujui deal. Jawaban akhir memakai message dari hasil tool apa adanya.",
    input: z.discriminatedUnion("action", [
      z
        .object({
          action: z.literal("join"),
          species: z.string().trim().min(1).max(60),
          kg: kgSchema,
          grade: z.enum(["A", "B"]).optional(),
          proposed_price_per_kg: pricePerKgSchema.optional(),
          max_price_per_kg: pricePerKgSchema.optional(),
        })
        .strict()
        .refine(
          (input) =>
            input.proposed_price_per_kg === undefined ||
            input.max_price_per_kg === undefined ||
            input.proposed_price_per_kg <= input.max_price_per_kg,
          { message: "Harga usulan tidak boleh melebihi plafon maksimal." },
        ),
      z
        .object({
          action: z.literal("cancel"),
          species: z.string().trim().min(1).max(60).optional(),
        })
        .strict(),
    ]),
    parameters: obj(
      {
        action: { type: "string", enum: ["join", "cancel"] },
        species: { type: "string" },
        kg: { type: "number" },
        grade: { type: "string", enum: ["A", "B"] },
        proposed_price_per_kg: { type: "integer" },
        max_price_per_kg: { type: "integer" },
      },
      ["action"],
    ),
    permission: "mitra",
    authority: "agent",
    sideEffect: "write",
    idempotencyKey: (input) =>
      input.action === "cancel"
        ? `waitlist:cancel:${input.species?.trim().toLowerCase() ?? "-"}`
        : `waitlist:join:${input.species.trim().toLowerCase()}:${input.kg}:` +
          `${input.grade ?? "-"}:${input.proposed_price_per_kg ?? "-"}:` +
          `${input.max_price_per_kg ?? "-"}`,
    handler: async (input, ctx) => {
      const data = await callBackend<unknown>("/api/partner-requests/waitlist", {
        method: "POST",
        body:
          input.action === "cancel"
            ? {
                action: "cancel",
                ...(input.species !== undefined ? { species: input.species.trim() } : {}),
              }
            : {
                action: "join",
                species: input.species.trim(),
                kg: input.kg,
                ...(input.grade !== undefined ? { grade: input.grade } : {}),
                ...(input.proposed_price_per_kg !== undefined
                  ? { proposed_price_per_kg: input.proposed_price_per_kg }
                  : {}),
                ...(input.max_price_per_kg !== undefined
                  ? { max_price_per_kg: input.max_price_per_kg }
                  : {}),
              },
        ...toolRequestOptions(ctx),
      });
      return (
        "Status antrean dan stok mengikuti pesan backend ini, bukan deal yang sudah disetujui. " +
        `Pesan untuk mitra, pakai apa adanya: ${backendMessage(data)}`
      );
    },
  }),
];
