import { z } from "zod";

export const gradeSchema = z.enum(["A", "B"]);
export const iceSchema = z.enum(["aman", "menipis", "habis"]);
export type Grade = z.infer<typeof gradeSchema>;
export type Ice = z.infer<typeof iceSchema>;

const nullToUndefined = (v: unknown) => (v === null ? undefined : v);

export const batchInputSchema = z.object({
  species: z.string().min(1).max(60),
  kg: z.number().positive().max(1_000_000),
  grade: gradeSchema,
  ice: iceSchema.default("aman"),
  ask_price_per_kg: z.preprocess(
    nullToUndefined,
    z.number().int().positive().max(1_000_000_000).optional(),
  ),
  bound_partner_id: z.preprocess(nullToUndefined, z.string().min(1).max(64).optional()),
  bound_reason: z.preprocess(nullToUndefined, z.enum(["utang", "langganan"]).optional()),
});
export type BatchInput = z.output<typeof batchInputSchema>;

export const intakeRequestSchema = z
  .object({
    text: z.string().min(1, "Field text wajib diisi.").max(2000),
  })
  .strict();

export const replyParseRequestSchema = z
  .object({
    text: z.string().min(1, "Field text wajib diisi.").max(2000),
    reference_price_per_kg: z.preprocess(
      nullToUndefined,
      z.number().positive().max(1_000_000_000).optional(),
    ),
  })
  .strict();

export const guideAskRequestSchema = z
  .object({
    question: z.string().trim().min(2, "Pertanyaan minimal 2 karakter.").max(500),
    role: z.enum(["public", "pelelang", "mitra"]).default("public"),
    current_path: z.string().max(120).default("/"),
    history: z
      .array(
        z
          .object({
            role: z.enum(["user", "assistant"]),
            content: z.string().max(400),
          })
          .strict(),
      )
      .max(6)
      .optional(),
  })
  .strict();

export const agentRunRequestSchema = z
  .object({
    // Sapaan pendek ("hi", "p", "ya") adalah pesan chat yang sah dan harus
    // sampai ke LLM; yang ditolak hanya goal kosong.
    goal: z.string().trim().min(1, "Field goal wajib diisi.").max(2000),
    role: z.enum(["pelelang", "mitra", "agent"]).default("pelelang"),
    actor_id: z.string().min(1).max(64).default("pelelang"),
    run_id: z.string().min(1).max(64).optional(),
    /** Token aktor dari backend (kanal WhatsApp): identitas untuk tool call tanpa cookie. */
    actor_token: z.string().min(10).max(4096).optional(),
    /** Riwayat percakapan kanal chat (mis. WA) supaya agent paham balasan pendek. */
    history: z
      .array(
        z
          .object({
            role: z.enum(["user", "assistant"]),
            content: z.string().min(1).max(2000),
          })
          .strict(),
      )
      .max(20)
      .optional(),
    tasks: z
      .array(
        z
          .object({
            label: z.string().min(1).max(200),
            tool: z.string().min(1).max(64),
          })
          .strict(),
      )
      .max(10)
      .optional(),
  })
  .strict();
