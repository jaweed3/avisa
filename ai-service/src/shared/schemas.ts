import { z } from "zod";

export const gradeSchema = z.enum(["A", "B"]);
export const iceSchema = z.enum(["aman", "menipis", "habis"]);
export type Grade = z.infer<typeof gradeSchema>;
export type Ice = z.infer<typeof iceSchema>;

const nullToUndefined = (v: unknown) => (v === null ? undefined : v);

export const batchInputSchema = z.object({
  species: z.string().min(1),
  kg: z.number().positive(),
  grade: gradeSchema,
  ice: iceSchema.default("aman"),
  ask_price_per_kg: z.preprocess(nullToUndefined, z.number().int().positive().optional()),
  bound_partner_id: z.preprocess(nullToUndefined, z.string().min(1).optional()),
  bound_reason: z.preprocess(nullToUndefined, z.enum(["utang", "langganan"]).optional()),
});
export type BatchInput = z.output<typeof batchInputSchema>;

export const intakeRequestSchema = z.object({
  text: z.string().min(1, "Field text wajib diisi."),
});

export const replyParseRequestSchema = z.object({
  text: z.string().min(1, "Field text wajib diisi."),
  reference_price_per_kg: z.preprocess(nullToUndefined, z.number().positive().optional()),
});

export const agentRunRequestSchema = z.object({
  goal: z.string().min(1, "Field goal wajib diisi."),
  role: z.enum(["pelelang", "mitra", "agent"]).default("pelelang"),
  actor_id: z.string().min(1).default("pelelang"),
  run_id: z.string().min(1).optional(),
  tasks: z
    .array(
      z.object({
        label: z.string().min(1),
        tool: z.string().min(1),
      }),
    )
    .optional(),
});
