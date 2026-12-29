import { z } from "zod";

export const gradeSchema = z.enum(["A", "B"]);
export const iceSchema = z.enum(["aman", "menipis", "habis"]);
export type Grade = z.infer<typeof gradeSchema>;
export type Ice = z.infer<typeof iceSchema>;

export const batchInputSchema = z.object({
  species: z.string().min(1),
  kg: z.number().positive(),
  grade: gradeSchema,
  ice: iceSchema.default("aman"),
});
export type BatchInput = z.output<typeof batchInputSchema>;

export const intakeSchema = z.object({ text: z.string().min(1) });
export const confirmBatchesSchema = z.object({ batches: z.array(batchInputSchema).min(1) });
export const planSchema = z.object({ batchIds: z.array(z.string().min(1)).min(1) });
const optionalPositive = z
  .number()
  .positive()
  .nullish()
  .transform((v) => v ?? undefined);
export const respondSchema = z.object({
  action: z.enum(["accept", "reject", "negotiate"]),
  pricePerKg: optionalPositive,
  kg: optionalPositive,
  note: z
    .string()
    .nullish()
    .transform((v) => v ?? undefined),
  /** Hanya true kalau pelelang sendiri yang approve nego yang sudah naik. */
  approvedByPelelang: z.boolean().optional(),
});
export type RespondInput = z.output<typeof respondSchema>;
export const settleSchema = z.object({
  actualKg: z.number().nonnegative(),
  paidAmount: z.number().nonnegative().default(0),
});

export const partnerKindSchema = z.enum(["resto", "pasar", "pengolah"]);
export type PartnerKind = z.infer<typeof partnerKindSchema>;
export interface Partner {
  id: string;
  name: string;
  kind: PartnerKind;
  capacityKg: number;
  grades: Grade[];
  basePrice: number;
  yesterdayPrice: number;
  tengkulakPrice: number;
}
