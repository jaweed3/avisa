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
export const respondSchema = z.object({
  action: z.enum(["accept", "reject", "negotiate"]),
  pricePerKg: z.number().positive().optional(),
  kg: z.number().positive().optional(),
  note: z.string().optional(),
});
export type RespondInput = z.infer<typeof respondSchema>;
export const settleSchema = z.object({
  actualKg: z.number().nonnegative(),
  paidAmount: z.number().nonnegative().default(0),
});

export type PartnerKind = "resto" | "pasar" | "pengolah";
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
