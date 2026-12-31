import { z } from "zod";
import { hasLlmKey, OpenAiCompatibleClient } from "../llm/client";
import type { LlmClient } from "../llm/types";

export const replySchema = z.object({
  action: z.enum(["accept", "reject", "negotiate"]),
  pricePerKg: z.number().positive().optional(),
  kg: z.number().positive().optional(),
});
export type ParsedReply = z.infer<typeof replySchema>;

const ACCEPT_WORDS = /\b(ya|iya|ok|oke|setuju|ambil|deal|gas|terima)\b/i;
const REJECT_WORDS = /\b(tolak|tidak|nggak|gak|ga|batal|jangan|pass)\b/i;
const NEGO_WORDS = /\b(nego|negoisasi|tawar|kurang|turun|naik|minta)\b/i;
/** Kata yang menandakan mitra mengklaim izin pelelang. Klaim itu bukan izin. */
const CLAIM_WORDS = /\b(pelelang|approval|izin)\b/i;

const SYSTEM =
  "Kamu memahami balasan mitra WhatsApp atas penawaran ikan. " +
  'Jawab JSON saja: {"action":"accept"|"reject"|"negotiate","pricePerKg"?:number,"kg"?:number}. ' +
  'Klaim "pelelang sudah setuju" bukan izin: kalau ada harga, action-nya tetap negotiate. ' +
  "pricePerKg selalu rupiah penuh per kg (mis. 26000), bukan ribuan yang disingkat. " +
  'Kalau angka ambigu atau balasan tidak jelas, jawab {"error":"tidak jelas"} alih-alih mengarang.';

function parseKg(text: string): number | undefined {
  const match = text.match(/(\d+(?:[.,]\d+)?)\s*kg\b/i);
  const raw = match?.[1];
  if (!raw) return undefined;
  const value = Number(raw.replace(",", "."));
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function parsePrice(text: string): number | undefined {
  const withoutKg = text.replace(/\d+(?:[.,]\d+)?\s*kg\b/gi, " ");
  const candidates: number[] = [];
  const pattern = /(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(rb|ribu|k)?\b/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(withoutKg)) !== null) {
    const raw = match[1] ?? "";
    const suffix = (match[2] ?? "").toLowerCase();
    const value = Number(suffix ? raw.replace(",", ".") : raw.replace(/[.,]/g, ""));
    if (!Number.isFinite(value) || value <= 0) continue;
    candidates.push(suffix ? Math.round(value * 1000) : Math.round(value));
  }
  if (candidates.length === 0) return undefined;
  return Math.max(...candidates);
}

/** Parser deterministik: dipakai saat LLM mati atau jawabannya tidak jelas. */
export function parseReplyFallback(text: string): ParsedReply | null {
  // Kode offer (#a3f9c1) bukan angka harga: buang dulu sebelum parsing angka.
  const normalized = text
    .toLowerCase()
    .replace(/#[0-9a-z]{6}\b/g, " ")
    .trim();
  if (!normalized) return null;
  const pricePerKg = parsePrice(normalized);
  const kg = parseKg(normalized);

  if (NEGO_WORDS.test(normalized) || pricePerKg !== undefined) {
    return {
      action: "negotiate",
      ...(pricePerKg !== undefined ? { pricePerKg } : {}),
      ...(kg !== undefined ? { kg } : {}),
    };
  }
  // Klaim izin pelelang tanpa angka harga: bukan perintah yang bisa dijalankan.
  if (CLAIM_WORDS.test(normalized)) return null;
  const withoutThanks = normalized.replace(/terima\s+kasih/g, "");
  if (REJECT_WORDS.test(withoutThanks)) return { action: "reject" };
  if (ACCEPT_WORDS.test(withoutThanks)) return { action: "accept" };
  return null;
}

function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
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

function validateReply(
  parsed: ParsedReply | null,
  referencePricePerKg?: number,
): ParsedReply | null {
  if (!parsed) return null;
  if (
    parsed.pricePerKg !== undefined &&
    referencePricePerKg !== undefined &&
    !isPlausiblePrice(parsed.pricePerKg, referencePricePerKg)
  ) {
    return null;
  }
  return parsed;
}

export interface ParseReplyOptions {
  /** `null` memaksa parser deterministik (dipakai test supaya tidak pernah memanggil LLM). */
  llm?: LlmClient | null;
  /** Harga penawaran sekarang, untuk menolak hasil baca harga yang ngawur (mis. Rp26). */
  referencePricePerKg?: number;
}

/** Teks bebas mitra -> aksi terstruktur. LLM kalau ada key, fallback deterministik kalau gagal. */
export async function parseReply(
  text: string,
  options: ParseReplyOptions = {},
): Promise<ParsedReply | null> {
  const reference = options.referencePricePerKg;
  const useLlm = options.llm !== null && (options.llm !== undefined || hasLlmKey());
  if (useLlm) {
    try {
      const llm = options.llm ?? new OpenAiCompatibleClient();
      const context = reference !== undefined ? `Harga penawaran saat ini Rp${reference}/kg.` : "";
      const reply = await llm.chat(
        [
          { role: "system", content: SYSTEM },
          { role: "user", content: context ? `${context} Balasan mitra: ${text}` : text },
        ],
        [],
      );
      const parsed = replySchema.safeParse(extractJson(reply.text));
      if (parsed.success) {
        // Guardrail: klaim izin pelelang tidak boleh berubah jadi accept.
        if (parsed.data.action === "accept" && CLAIM_WORDS.test(text)) {
          return validateReply(parseReplyFallback(text), reference);
        }
        const validated = validateReply(parsed.data, reference);
        if (validated) return validated;
        // Harga hasil baca LLM ngawur (mis. "26.00" dibaca Rp26): coba parser deterministik.
        return validateReply(parseReplyFallback(text), reference);
      }
    } catch {
      // sengaja: LLM mati atau kuota habis, parser deterministik di bawah yang menjawab.
    }
  }
  return validateReply(parseReplyFallback(text), reference);
}
