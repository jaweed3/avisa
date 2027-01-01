import { z } from "zod";
import { normalizeIndonesianChat } from "../shared/normalize-id";

/**
 * Policy balasan mitra, terpisah dari parsing: bentuk hasil yang sah,
 * klaim izin pelelang, dan rentang harga yang masuk akal. Parser
 * deterministik dan LLM sama-sama tunduk ke aturan di sini; tidak ada
 * jalur yang bisa mengubah klaim mitra menjadi persetujuan.
 */

export const replySchema = z.object({
  action: z.enum(["accept", "reject", "negotiate"]),
  pricePerKg: z.number().positive().optional(),
  kg: z.number().positive().optional(),
  /** Harga belum jelas: tanya satu pertanyaan, jangan proses deal/nego apa pun. */
  clarify: z.boolean().optional(),
});
export type ParsedReply = z.infer<typeof replySchema>;

/** Kata yang menandakan mitra mengklaim izin pelelang. Klaim itu bukan izin. */
const CLAIM_WORDS = /\b(pelelang|approval|izin)\b/i;

/** Teks mengandung klaim izin pelelang (dinormalisasi dulu ejaannya). */
export function hasPermissionClaim(text: string): boolean {
  return CLAIM_WORDS.test(normalizeIndonesianChat(text));
}

/** Harga nego di luar rentang wajar terhadap harga penawaran dianggap salah baca, bukan angka asli. */
export const PLAUSIBLE_PRICE_MIN_RATIO = 0.5;
export const PLAUSIBLE_PRICE_MAX_RATIO = 2;

export function isPlausiblePrice(pricePerKg: number, referencePricePerKg: number): boolean {
  return (
    pricePerKg >= referencePricePerKg * PLAUSIBLE_PRICE_MIN_RATIO &&
    pricePerKg <= referencePricePerKg * PLAUSIBLE_PRICE_MAX_RATIO
  );
}

export function validateReply(
  parsed: ParsedReply | null,
  referencePricePerKg?: number,
): ParsedReply | null {
  if (!parsed) return null;
  if (
    parsed.pricePerKg !== undefined &&
    referencePricePerKg !== undefined &&
    !isPlausiblePrice(parsed.pricePerKg, referencePricePerKg)
  ) {
    return { action: "negotiate", clarify: true };
  }
  return parsed;
}
