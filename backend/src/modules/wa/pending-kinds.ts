import { z } from "zod";
import { MAX_KG, MAX_MONEY } from "../../shared/limits";
import { ValidationError } from "../../shared/errors";

/** Aksi manusia yang boleh disiapkan agent; eksekusinya menunggu balasan YA. */
export const PENDING_KINDS = [
  "allocation.approve",
  "offer.decide",
  "request.decide",
  "deal.settle",
  "deal.weigh",
  "deal.cancel.request",
  "deal.pay",
  "deal.cancel",
  "batch.downgrade",
  "batch.rescue",
  "report.closeDay",
] as const;

export type PendingKind = (typeof PENDING_KINDS)[number];

const idSchema = z.string().min(1).max(64);
const moneySchema = z.number().int().positive().max(MAX_MONEY);
const paidAmountSchema = z.number().nonnegative().max(MAX_MONEY);
const kgSchema = z.number().positive().max(MAX_KG);

/** Bentuk payload per jenis aksi; satuan uang (rupiah) dan berat (kg) dipisah. */
export const pendingPayloadSchemas = {
  "allocation.approve": z.object({ allocation_id: idSchema }).strict(),
  // Keputusan nego mitra di bawah kisaran yang boleh dijawab agent sendiri.
  // Dibuat deterministik oleh domain saat nego naik ke pelelang, bukan oleh
  // agent: balasan YA/TIDAK pelelang yang mengeksekusinya.
  "offer.decide": z
    .object({
      offer_id: idSchema,
      partner_id: idSchema,
      partner_name: z.string().min(1).max(120),
      kg: kgSchema,
      price_per_kg: moneySchema,
    })
    .strict(),
  // Keputusan pelelang atas permintaan ikan mitra yang stoknya sedang ditahan.
  // Dibuat deterministik oleh domain saat mitra membalas AMBIL, bukan oleh agent.
  "request.decide": z
    .object({
      request_id: idSchema,
      partner_id: idSchema,
      partner_name: z.string().min(1).max(120),
      species: z.string().min(1).max(60),
      grade: z.enum(["A", "B"]),
      kg: kgSchema,
      price_per_kg: moneySchema,
      subtotal: moneySchema,
    })
    .strict(),
  "deal.settle": z
    .object({ deal_id: idSchema, actual_kg: kgSchema, paid_amount: paidAmountSchema })
    .strict(),
  "deal.weigh": z
    .object({
      deal_id: idSchema,
      partner_id: idSchema,
      partner_name: z.string().min(1).max(120),
      species: z.string().min(1).max(60),
      grade: z.enum(["A", "B"]),
      old_kg: kgSchema,
      actual_kg: kgSchema,
      price_per_kg: moneySchema,
      receivable: moneySchema,
      reporter_role: z.enum(["pelelang", "mitra"]),
    })
    .strict(),
  "deal.cancel.request": z
    .object({
      deal_id: idSchema,
      partner_id: idSchema,
      partner_name: z.string().min(1).max(120),
      species: z.string().min(1).max(60),
      grade: z.enum(["A", "B"]),
      kg: kgSchema,
      price_per_kg: moneySchema,
      receivable: moneySchema,
      paid_amount: paidAmountSchema,
      reporter_role: z.enum(["pelelang", "mitra"]),
      reason: z.string().min(1).max(200).optional(),
    })
    .strict(),
  "deal.pay": z
    .object({
      deal_id: idSchema.optional(),
      partner_id: idSchema.optional(),
      partner_name: z.string().min(1).max(120).optional(),
      species: z.string().min(1).max(60).optional(),
      amount: moneySchema,
      allocations: z
        .array(z.object({ deal_id: idSchema, amount: moneySchema }).strict())
        .max(50)
        .optional(),
    })
    .strict()
    .refine((value) => Boolean(value.deal_id || value.partner_id), {
      message: "deal_id atau partner_id wajib ada",
    }),
  "deal.cancel": z
    .object({ deal_id: idSchema, reason: z.string().min(1).max(200).optional() })
    .strict(),
  "batch.downgrade": z.object({ batch_id: idSchema }).strict(),
  // Keputusan pelelang atas pilihan penyelamatan batch kritis dari trigger
  // inisiatif deterministik. YA menerbitkan penawaran, TIDAK menutup alert.
  "batch.rescue": z
    .object({
      alert_id: idSchema,
      batch_id: idSchema,
      partner_id: idSchema,
      partner_name: z.string().min(1).max(120),
      species: z.string().min(1).max(60),
      grade: z.enum(["A", "B"]),
      kg: kgSchema,
      price_per_kg: moneySchema,
      subtotal: moneySchema,
      downgrade: z.boolean(),
      below_floor: z.boolean(),
    })
    .strict(),
  "report.closeDay": z.object({}).strict(),
} as const;

export const pendingActionInputSchema = z
  .object({
    kind: z.enum(PENDING_KINDS),
    payload: z.record(z.string(), z.unknown()),
  })
  .strict();

/** Validasi payload sesuai jenis aksi; hasil parse punya urutan key stabil per skema. */
export function validatePendingPayload(
  kind: PendingKind,
  payload: Record<string, unknown>,
): Record<string, unknown> {
  const schema = pendingPayloadSchemas[kind];
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new ValidationError(
      `Payload aksi ${kind} tidak valid: ${parsed.error.issues.map((i) => `${i.path.join(".") || "payload"} ${i.message}`).join("; ")}`,
      "VALIDATION_ERROR",
      parsed.error.issues.map((issue) => ({
        field: issue.path.join(".") || "payload",
        message: issue.message,
      })),
    );
  }
  return parsed.data as Record<string, unknown>;
}
