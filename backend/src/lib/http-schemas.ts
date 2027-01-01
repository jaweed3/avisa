import { z } from "zod";
import { MAX_KG, MAX_MONEY } from "../shared/limits";
import {
  gradeSchema,
  iceSchema,
  partnerKindSchema,
  type BatchInput,
  type DemandInput,
  type RespondInput,
} from "../shared/schemas";

const nullToUndefined = (v: unknown) => (v === null ? undefined : v);
const MAX_ID = 64;

export const httpPartnerInviteSchema = z
  .object({
    name: z
      .string()
      .min(1, "Nama mitra wajib diisi.")
      .max(120, "Nama mitra maksimal 120 karakter."),
    phone: z.string().min(8, "Nomor WhatsApp tidak valid.").max(20, "Nomor WhatsApp tidak valid."),
    email: z.preprocess(
      nullToUndefined,
      z.string().email("Email tidak valid.").max(255).optional(),
    ),
    kind: partnerKindSchema,
    capacity_kg: z.number().positive("Kapasitas harus lebih dari 0.").max(MAX_KG),
    grades: z.enum(["A", "B", "AB"]),
    base_price: z.number().int().nonnegative().max(MAX_MONEY),
    yesterday_price: z.preprocess(
      nullToUndefined,
      z.number().int().nonnegative().max(MAX_MONEY).optional(),
    ),
    tengkulak_price: z.preprocess(
      nullToUndefined,
      z.number().int().nonnegative().max(MAX_MONEY).optional(),
    ),
  })
  .strict();

export const httpIntakeSchema = z
  .object({
    text: z
      .string()
      .min(1, "Field text wajib diisi.")
      .max(2000, "Teks intake maksimal 2000 karakter."),
  })
  .strict();

const photoUrlSchema = z
  .string()
  .regex(
    /^\/api\/batches\/photos\/\d{4}-\d{2}-\d{2}\/[a-zA-Z0-9-]+\.(jpg|jpeg|png|webp)$/,
    "URL foto harus menggunakan path proxy /api/batches/photos/YYYY-MM-DD/nama-file.",
  );

export const httpBatchInputSchema = z
  .object({
    species: z.string().min(1, "Jenis ikan wajib diisi.").max(60),
    kg: z.number().positive("Berat batch harus lebih dari 0.").max(MAX_KG),
    grade: gradeSchema,
    ice: iceSchema.default("aman"),
    ask_price_per_kg: z.preprocess(
      nullToUndefined,
      z.number().int().positive().max(MAX_MONEY).optional(),
    ),
    bound_partner_id: z.preprocess(nullToUndefined, z.string().min(1).max(MAX_ID).optional()),
    bound_reason: z.preprocess(nullToUndefined, z.enum(["utang", "langganan"]).optional()),
    origin_label: z.preprocess(nullToUndefined, z.string().max(160).optional()),
    condition_note: z.preprocess(nullToUndefined, z.string().max(1000).optional()),
    photos: z.preprocess(nullToUndefined, z.array(photoUrlSchema).max(3).optional()),
  })
  .strict();

export const httpUpdateBatchSchema = z
  .object({
    species: z.string().min(1, "Jenis ikan wajib diisi.").max(60).optional(),
    kg: z.number().positive("Berat batch harus lebih dari 0.").max(MAX_KG).optional(),
    ice: iceSchema.optional(),
    ask_price_per_kg: z.number().int().positive().max(MAX_MONEY).nullable().optional(),
    origin_label: z.string().max(160).nullable().optional(),
    condition_note: z.string().max(1000).nullable().optional(),
    photos: z.array(photoUrlSchema).max(3).optional(),
  })
  .strict();

export const httpConfirmBatchesSchema = z
  .object({
    batches: z
      .array(httpBatchInputSchema)
      .min(1, "Minimal satu batch wajib diisi.")
      .max(50, "Maksimal 50 batch per permintaan."),
  })
  .strict();

export function toBatchInput(row: z.output<typeof httpBatchInputSchema>): BatchInput {
  return {
    species: row.species,
    kg: row.kg,
    grade: row.grade,
    ice: row.ice,
    askPricePerKg: row.ask_price_per_kg,
    boundPartnerId: row.bound_partner_id,
    boundReason: row.bound_reason,
    originLabel: row.origin_label,
    conditionNote: row.condition_note,
    photos: row.photos,
  };
}

export const httpUpdatePartnerPhoneSchema = z
  .object({
    phone: z
      .string()
      .regex(/^62\d{8,15}$/, "Nomor WhatsApp harus format 628... (10-17 digit tanpa + atau spasi).")
      .nullable(),
  })
  .strict();

export const httpDemandInputSchema = z
  .object({
    partner_id: z.string().min(1, "partner_id wajib diisi.").max(MAX_ID).optional(),
    species: z
      .string()
      .min(1)
      .max(60)
      .nullish()
      .transform((v) => v ?? null),
    grade: gradeSchema,
    kg_per_day: z.number().positive("Kebutuhan harian harus lebih dari 0.").max(MAX_KG),
    max_price_per_kg: z.number().int().positive("Plafon harga harus lebih dari 0.").max(MAX_MONEY),
    active: z.boolean().default(true),
  })
  .strict();

export function toDemandInput(
  row: z.output<typeof httpDemandInputSchema>,
  partnerId: string,
): DemandInput {
  return {
    partnerId,
    species: row.species,
    grade: row.grade,
    kgPerDay: row.kg_per_day,
    maxPricePerKg: row.max_price_per_kg,
    active: row.active,
  };
}

export const httpPlanSchema = z
  .object({
    batch_ids: z
      .array(z.string().min(1).max(MAX_ID))
      .min(1, "batch_ids wajib berisi minimal satu UUID batch.")
      .max(50),
  })
  .strict();

export const httpManualAllocationSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            batch_id: z.string().min(1).max(MAX_ID),
            partner_id: z.string().min(1).max(MAX_ID),
            kg: z.number().positive("Berat harus lebih dari 0.").max(MAX_KG),
            price_per_kg: z.number().int().positive("Harga harus lebih dari 0.").max(MAX_MONEY),
            reason: z.preprocess(nullToUndefined, z.string().max(400).optional()),
          })
          .strict(),
      )
      .min(1, "Minimal satu baris alokasi manual wajib diisi.")
      .max(50),
  })
  .strict();

export const httpReviseLinesSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            line_id: z.string().min(1, "line_id wajib diisi.").max(MAX_ID),
            kg: z.number().positive("Berat harus lebih dari 0.").max(MAX_KG).optional(),
            price_per_kg: z
              .number()
              .int()
              .positive("Harga harus lebih dari 0.")
              .max(MAX_MONEY)
              .optional(),
          })
          .strict(),
      )
      .min(1, "Minimal satu baris revisi wajib diisi.")
      .max(50),
  })
  .strict();

const optionalPositive = z.preprocess(
  nullToUndefined,
  z.number().positive().max(MAX_MONEY).optional(),
);
const optionalKg = z.preprocess(nullToUndefined, z.number().positive().max(MAX_KG).optional());

export const httpRespondSchema = z
  .object({
    action: z.enum(["accept", "reject", "negotiate"]),
    price_per_kg: optionalPositive,
    kg: optionalKg,
    note: z.preprocess(nullToUndefined, z.string().max(300).optional()),
  })
  .strict();

export function toRespondInput(row: z.output<typeof httpRespondSchema>): RespondInput {
  return {
    action: row.action,
    pricePerKg: row.price_per_kg,
    kg: row.kg,
    note: row.note,
    // Keputusan nego eskalasi TIDAK lewat sini: hanya endpoint approve-negotiation
    // (dengan confirm:true) yang boleh menyetel flag ini.
    approvedByPelelang: false,
  };
}

export const httpSettleSchema = z
  .object({
    actual_kg: z.number().nonnegative("Berat aktual tidak boleh negatif.").max(MAX_KG),
    paid_amount: z
      .number()
      .nonnegative("Nominal bayar tidak boleh negatif.")
      .max(MAX_MONEY)
      .default(0),
  })
  .strict();

export const httpRedistributeSchema = z
  .object({
    partner_id: z.preprocess(nullToUndefined, z.string().min(1).max(MAX_ID).optional()),
    kg: optionalKg,
    price_per_kg: z.preprocess(
      nullToUndefined,
      z.number().int().positive("Harga harus lebih dari 0.").max(MAX_MONEY).optional(),
    ),
  })
  .strict();

export const httpPayDealSchema = z
  .object({
    amount: z.number().int().positive("Nominal pelunasan harus lebih dari 0.").max(MAX_MONEY),
  })
  .strict();

export const httpDealAdjustmentSchema = z
  .object({
    action: z.enum(["weigh", "cancel", "pay"]),
    deal_id: z.string().min(1).max(64).optional(),
    species: z.string().min(1).max(60).optional(),
    actual_kg: z.number().positive().max(MAX_KG).optional(),
    amount: z.number().int().positive().max(MAX_MONEY).optional(),
    partner_name: z.string().min(1).max(120).optional(),
    reason: z.string().min(1).max(200).optional(),
  })
  .strict();

export const httpCancelDealSchema = z
  .object({
    reason: z.preprocess(nullToUndefined, z.string().min(1).max(200).optional()),
  })
  .strict();

/** Keputusan manusia atas nego yang naik ke pelelang: wajib konfirmasi eksplisit. */
export const httpApproveNegotiationSchema = z
  .object({
    decision: z.enum(["accept", "reject"]),
    confirm: z.literal(true, {
      message: "Field confirm wajib true untuk keputusan nego yang dieskalasi.",
    }),
  })
  .strict();
