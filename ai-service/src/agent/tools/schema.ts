import { z } from "zod";

/** Skema parameter JSON untuk LLM: properti + daftar field wajib. */
export function obj(
  properties: Record<string, unknown>,
  required: string[] = [],
): Record<string, unknown> {
  return {
    type: "object",
    properties,
    ...(required.length > 0 ? { required } : {}),
    additionalProperties: false,
  };
}

/**
 * Normalisasi angka input tool, satu tempat untuk semua domain.
 * Model kadang mengirim angka sebagai string; terima bentuk itu, tetapi
 * boolean dan teks bebas tetap ditolak (tidak seperti z.coerce).
 * Ini murni parsing bentuk: batas izin dan kewajaran harga adalah policy
 * backend/policy, bukan urusan skema ini.
 */
export const numericInputSchema = z.union([
  z.number(),
  z
    .string()
    .trim()
    .regex(/^\d+(\.\d+)?$/)
    .transform(Number),
]);

/** Kilo yang diminta/dijanjikan: positif. */
export const kgInputSchema = numericInputSchema.pipe(z.number().positive().max(1_000_000));

/** Kilo timbang aktual: boleh nol (tidak jadi ambil sama sekali). */
export const actualKgInputSchema = numericInputSchema.pipe(z.number().nonnegative().max(1_000_000));

/**
 * Harga per kg usulan mitra: angka di bawah 1000 dibaca sebagai ribuan
 * ("26" berarti Rp26.000), sama seperti gaya chat mitra.
 */
export const pricePerKgInputSchema = numericInputSchema.pipe(
  z
    .number()
    .int()
    .positive()
    .max(1_000_000_000)
    .transform((value) => (value < 1000 ? value * 1000 : value)),
);

/** Nominal pembayaran rupiah penuh: tanpa tafsir ribuan. */
export const amountInputSchema = numericInputSchema.pipe(
  z.number().int().positive().max(1_000_000_000),
);
