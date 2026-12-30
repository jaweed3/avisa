import { z } from "zod";
import {
  gradeSchema,
  iceSchema,
  type BatchInput,
  type DemandInput,
  type RespondInput,
} from "../shared/schemas";

const nullToUndefined = (v: unknown) => (v === null ? undefined : v);

export const httpIntakeSchema = z.object({
  text: z.string().min(1, "Field text wajib diisi."),
});

export const httpBatchInputSchema = z.object({
  species: z.string().min(1, "Jenis ikan wajib diisi."),
  kg: z.number().positive("Berat batch harus lebih dari 0."),
  grade: gradeSchema,
  ice: iceSchema.default("aman"),
  ask_price_per_kg: z.preprocess(nullToUndefined, z.number().int().positive().optional()),
  bound_partner_id: z.preprocess(nullToUndefined, z.string().min(1).optional()),
  bound_reason: z.preprocess(nullToUndefined, z.enum(["utang", "langganan"]).optional()),
});

export const httpConfirmBatchesSchema = z.object({
  batches: z.array(httpBatchInputSchema).min(1, "Minimal satu batch wajib diisi."),
});

export function toBatchInput(row: z.output<typeof httpBatchInputSchema>): BatchInput {
  return {
    species: row.species,
    kg: row.kg,
    grade: row.grade,
    ice: row.ice,
    askPricePerKg: row.ask_price_per_kg,
    boundPartnerId: row.bound_partner_id,
    boundReason: row.bound_reason,
  };
}

export const httpDemandInputSchema = z.object({
  partner_id: z.string().min(1, "partner_id wajib diisi."),
  species: z
    .string()
    .min(1)
    .nullish()
    .transform((v) => v ?? null),
  grade: gradeSchema,
  kg_per_day: z.number().positive("Kebutuhan harian harus lebih dari 0."),
  max_price_per_kg: z.number().int().positive("Plafon harga harus lebih dari 0."),
  active: z.boolean().default(true),
});

export function toDemandInput(row: z.output<typeof httpDemandInputSchema>): DemandInput {
  return {
    partnerId: row.partner_id,
    species: row.species,
    grade: row.grade,
    kgPerDay: row.kg_per_day,
    maxPricePerKg: row.max_price_per_kg,
    active: row.active,
  };
}

export const httpPlanSchema = z.object({
  batch_ids: z.array(z.string().min(1)).min(1, "batch_ids wajib berisi minimal satu UUID batch."),
});

export const httpReviseLinesSchema = z.object({
  items: z
    .array(
      z.object({
        line_id: z.string().min(1, "line_id wajib diisi."),
        kg: z.number().positive("Berat harus lebih dari 0.").optional(),
        price_per_kg: z.number().int().positive("Harga harus lebih dari 0.").optional(),
      }),
    )
    .min(1, "Minimal satu baris revisi wajib diisi."),
});

const optionalPositive = z.preprocess(nullToUndefined, z.number().positive().optional());

export const httpRespondSchema = z.object({
  action: z.enum(["accept", "reject", "negotiate"]),
  price_per_kg: optionalPositive,
  kg: optionalPositive,
  note: z.preprocess(nullToUndefined, z.string().optional()),
  approved_by_pelelang: z.boolean().optional(),
});

export function toRespondInput(row: z.output<typeof httpRespondSchema>): RespondInput {
  return {
    action: row.action,
    pricePerKg: row.price_per_kg,
    kg: row.kg,
    note: row.note,
    approvedByPelelang: row.approved_by_pelelang,
  };
}

export const httpSettleSchema = z.object({
  actual_kg: z.number().nonnegative("Berat aktual tidak boleh negatif."),
  paid_amount: z.number().nonnegative("Nominal bayar tidak boleh negatif.").default(0),
});

export const httpCancelDealSchema = z.object({
  reason: z.preprocess(nullToUndefined, z.string().min(1).max(200).optional()),
});
