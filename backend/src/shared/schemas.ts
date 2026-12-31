import { z } from "zod";

export const gradeSchema = z.enum(["A", "B"]);
export const iceSchema = z.enum(["aman", "menipis", "habis"]);
export type Grade = z.infer<typeof gradeSchema>;
export type Ice = z.infer<typeof iceSchema>;

/** Terima null dari JSON/LLM tapi keluarkan properti opsional undefined di Zod v4. */
const nullToUndefined = (v: unknown) => (v === null ? undefined : v);

export const batchInputSchema = z.object({
  species: z.string().min(1).max(60),
  kg: z.number().positive().max(1_000_000),
  grade: gradeSchema,
  ice: iceSchema.default("aman"),
  /** Harga minta pengepul per kg. Kosong = pakai harga dasar mitra seperti sebelumnya. */
  askPricePerKg: z.preprocess(
    nullToUndefined,
    z.number().int().positive().max(1_000_000_000).optional(),
  ),
  /** Batch terikat utang/langganan ke satu mitra: tidak dialokasikan bebas. */
  boundPartnerId: z.preprocess(nullToUndefined, z.string().min(1).max(64).optional()),
  boundReason: z.preprocess(nullToUndefined, z.enum(["utang", "langganan"]).optional()),
  /** Detail fisik & foto tangkapan opsional (path proxy BE /api/batches/photos/...). */
  originLabel: z.preprocess(nullToUndefined, z.string().max(160).optional()),
  conditionNote: z.preprocess(nullToUndefined, z.string().max(1000).optional()),
  photos: z.preprocess(nullToUndefined, z.array(z.string().min(1).max(500)).max(3).optional()),
});
export type BatchInput = z.output<typeof batchInputSchema>;

export const intakeSchema = z.object({ text: z.string().min(1) });
export const confirmBatchesSchema = z.object({ batches: z.array(batchInputSchema).min(1) });
export const planSchema = z.object({ batchIds: z.array(z.string().min(1)).min(1) });
const optionalPositive = z.preprocess(
  nullToUndefined,
  z.number().positive().max(1_000_000_000).optional(),
);
export const respondSchema = z.object({
  action: z.enum(["accept", "reject", "negotiate"]),
  pricePerKg: optionalPositive,
  kg: optionalPositive,
  note: z.preprocess(nullToUndefined, z.string().max(300).optional()),
  /** Hanya true kalau pelelang sendiri yang approve nego yang sudah naik. */
  approvedByPelelang: z.boolean().optional(),
});
export type RespondInput = z.output<typeof respondSchema>;
export const settleSchema = z.object({
  actualKg: z.number().nonnegative(),
  paidAmount: z.number().nonnegative().default(0),
});

export const partnerKindSchema = z.enum(["resto", "pasar", "pengolah", "umkm"]);
export type PartnerKind = z.infer<typeof partnerKindSchema>;

export const demandInputSchema = z.object({
  partnerId: z.string().min(1),
  species: z
    .string()
    .min(1)
    .nullish()
    .transform((v) => v ?? null),
  grade: gradeSchema,
  kgPerDay: z.number().positive(),
  maxPricePerKg: z.number().int().positive(),
  active: z.boolean().default(true),
});
export type DemandInput = z.output<typeof demandInputSchema>;

/** Kebutuhan harian satu mitra. species null = semua spesies. */
export interface PartnerDemand {
  id: string;
  partnerId: string;
  species: string | null;
  grade: Grade;
  kgPerDay: number;
  maxPricePerKg: number;
  active: boolean;
}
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
