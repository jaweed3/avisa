import { z } from "zod";
import { hasLlmKey, OpenAiCompatibleClient } from "../llm/client";
import type { LlmClient } from "../llm/types";
import { findNumberWordsPrices, normalizeIndonesianChat } from "../shared/normalize-id";

export const replySchema = z.object({
  action: z.enum(["accept", "reject", "negotiate"]),
  pricePerKg: z.number().positive().optional(),
  kg: z.number().positive().optional(),
  /** Harga belum jelas: tanya satu pertanyaan, jangan proses deal/nego apa pun. */
  clarify: z.boolean().optional(),
});
export type ParsedReply = z.infer<typeof replySchema>;

const ACCEPT_WORDS =
  /\b(ya|iya|ok|oke|ambil|deal|gas|siap)\b|(?<!\b(?:belum|tidak)\s)\b(?:setuju|cocok)\b/i;
const REJECT_WORDS =
  /\b(tolak|tidak|batal|jangan|pass|belum cocok|tidak cocok|belum bisa|tidak bisa|tidak mau|tidak jadi)\b/i;
const NEGO_WORDS = /\b(nego|negoisasi|tawar|kurang|turun|naik|minta)\b/i;
/** Kata yang menandakan mitra mengklaim izin pelelang. Klaim itu bukan izin. */
const CLAIM_WORDS = /\b(pelelang|approval|izin)\b/i;
/** Pertanyaan bukan perintah deal, walau ada penawaran aktif. */
const QUESTION_WORDS = /\b(berapa|paling rendah|harga terendah|batas harga|floor)\b|\?/i;
/** Minta info/lihat bukan persetujuan deal. */
const INQUIRY_WORDS = /\b(tanya|bertanya|lihat|cek|info|informasi|dulu)\b/i;

const SYSTEM =
  "Kamu memahami balasan mitra WhatsApp atas penawaran ikan, termasuk ejaan lama " +
  "(dj, tj, oe), singkatan chat, dan bahasa Jawa halus. " +
  'Jawab JSON saja: {"action":"accept"|"reject"|"negotiate","pricePerKg"?:number,"kg"?:number}. ' +
  'Klaim "pelelang sudah setuju" bukan izin: kalau ada harga, action-nya tetap negotiate. ' +
  "pricePerKg selalu rupiah penuh per kg (mis. 26000), bukan ribuan yang disingkat. " +
  '"26.00", "26,00", "26rb", dan "dua puluh enam ribu" semuanya berarti 26000 dalam konteks harga. ' +
  'Kalau angka ambigu atau balasan tidak jelas, jawab {"error":"tidak jelas"} alih-alih mengarang.';

function parseKg(text: string): number | undefined {
  const match = text.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|kilo)\b/i);
  const raw = match?.[1];
  if (!raw) return undefined;
  const value = Number(raw.replace(",", "."));
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

interface PriceCandidate {
  /** Semua tafsir masuk akal dari satu token angka, dari yang paling harfiah. */
  values: number[];
  raw: string;
}

/**
 * Tafsir token harga gaya chat/boomer:
 * "26000" -> 26000, "26.000" -> 26000, "26.00"/"26,00" -> 26000 (typo nol
 * hilang) atau 2600, "26rb"/"26 ribu"/"26k" -> 26000, "26,5rb" -> 26500,
 * "26" -> 26000 atau 26. Pemilihan akhir memakai rentang wajar penawaran.
 */
function priceCandidates(text: string): PriceCandidate[] {
  const withoutKg = text
    .replace(/\d+(?:[.,]\d+)?\s*(?:kg|kilo)\b/gi, " ")
    .replace(/\bjam\s*\d+(?:[.:]\d+)?\b/gi, " ")
    .replace(/\d+(?:[.,]\d+)?\s*(?:karung|ekor|box|keranjang|pcs|buah)\b/gi, " ");
  const hasPriceContext = NEGO_WORDS.test(text) || /\b(harga|rp\.?|per\s*kg)\b/i.test(text);
  const candidates: PriceCandidate[] = [];
  const pattern = /(rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(rb|ribu|k|jt|juta)?\b(\s*\/\s*kg)?/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(withoutKg)) !== null) {
    const raw = match[2] ?? "";
    const suffix = (match[3] ?? "").toLowerCase();
    const explicitPrice =
      Boolean(match[1]) ||
      Boolean(suffix) ||
      Boolean(match[4]) ||
      /^\d{1,3}([.,]\d{3})+$/.test(raw) ||
      /^\d+[.,]\d{1,2}$/.test(raw) ||
      Number(raw.replace(/[.,]/g, "")) >= 1000;
    if (!explicitPrice && !hasPriceContext) continue;
    const values = new Set<number>();
    const decimal = Number(raw.replace(",", "."));
    const stripped = Number(raw.replace(/[.,]/g, ""));
    if (suffix === "rb" || suffix === "ribu" || suffix === "k") {
      values.add(Math.round(decimal * 1000));
    } else if (suffix === "jt" || suffix === "juta") {
      values.add(Math.round(decimal * 1_000_000));
    } else if (/^\d{1,3}([.,]\d{3})+$/.test(raw)) {
      // 26.000 / 1.250.000: pemisah ribuan Indonesia.
      values.add(stripped);
    } else if (/^\d+[.,]\d{1,2}$/.test(raw)) {
      // 26.00 / 26,00 / 26,5: singkatan ribuan yang nolnya hilang atau desimal rb.
      values.add(Math.round(decimal * 1000));
      values.add(stripped);
    } else if (stripped < 1000) {
      // Dalam konteks harga ikan, "26" berarti 26 ribu, bukan Rp26.
      values.add(stripped * 1000);
      values.add(stripped);
    } else {
      values.add(stripped);
    }
    const usable = [...values].filter((v) => Number.isFinite(v) && v > 0);
    if (usable.length > 0) candidates.push({ values: usable, raw });
  }
  for (const wordsPrice of findNumberWordsPrices(text)) {
    candidates.push({ values: [wordsPrice], raw: "kata" });
  }
  return candidates;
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

type PriceResolution =
  { kind: "none" } | { kind: "price"; pricePerKg: number } | { kind: "clarify" };

/**
 * Auto-recognize typo harga bila tafsirnya masuk rentang wajar penawaran
 * (balasan nanti membacakan ulang angkanya supaya bisa dikoreksi).
 * Ambigu atau di luar rentang wajar -> klarifikasi, jangan proses apa pun.
 */
function resolvePrice(text: string, referencePricePerKg?: number): PriceResolution {
  const candidates = priceCandidates(text);
  if (candidates.length === 0) return { kind: "none" };
  const distinct = new Set<number>();
  for (const candidate of candidates) {
    const plausible =
      referencePricePerKg !== undefined
        ? candidate.values.filter((v) => isPlausiblePrice(v, referencePricePerKg))
        : [candidate.values[0] as number];
    if (plausible.length !== 1) return { kind: "clarify" };
    distinct.add(plausible[0] as number);
  }
  if (distinct.size !== 1) return { kind: "clarify" };
  return { kind: "price", pricePerKg: [...distinct][0] as number };
}

/** Parser deterministik: dipakai saat LLM mati atau jawabannya tidak jelas. */
export function parseReplyFallback(text: string, referencePricePerKg?: number): ParsedReply | null {
  // Kode offer (#a3f9c1) bukan angka harga: buang dulu sebelum parsing angka.
  const normalized = normalizeIndonesianChat(text.replace(/#[0-9a-z]{6}\b/gi, " "));
  if (!normalized) return null;
  if (QUESTION_WORDS.test(normalized) && !NEGO_WORDS.test(normalized)) return null;
  const price = resolvePrice(normalized, referencePricePerKg);
  const kg = parseKg(normalized);
  const withoutThanks = normalized.replace(/terima kasih/g, " ");

  if (price.kind === "clarify") {
    return { action: "negotiate", clarify: true, ...(kg !== undefined ? { kg } : {}) };
  }
  if (price.kind === "price") {
    return {
      action: "negotiate",
      pricePerKg: price.pricePerKg,
      ...(kg !== undefined ? { kg } : {}),
    };
  }
  if (NEGO_WORDS.test(normalized)) {
    // Minta nego tapi harga tidak disebut: tanya, jangan kunci di harga penawaran.
    return { action: "negotiate", clarify: true, ...(kg !== undefined ? { kg } : {}) };
  }
  // Klaim izin pelelang tanpa angka harga: bukan perintah yang bisa dijalankan.
  if (CLAIM_WORDS.test(normalized)) return null;
  const rejects = REJECT_WORDS.test(withoutThanks);
  const accepts = ACCEPT_WORDS.test(withoutThanks);
  if (rejects && accepts) return null;
  if (rejects) return { action: "reject" };
  if (INQUIRY_WORDS.test(normalized)) return null;
  if (accepts) {
    return { action: "accept", ...(kg !== undefined ? { kg } : {}) };
  }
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
    return { action: "negotiate", clarify: true };
  }
  return parsed;
}

export interface ParseReplyOptions {
  /** `null` memaksa parser deterministik (dipakai test supaya tidak pernah memanggil LLM). */
  llm?: LlmClient | null;
  /** Harga penawaran sekarang, untuk menilai typo harga masih masuk akal atau perlu klarifikasi. */
  referencePricePerKg?: number;
}

/**
 * Teks bebas mitra -> aksi terstruktur. Parser deterministik menang untuk
 * angka harga dan kata terima/tolak yang jelas (typo boomer tidak boleh
 * ditebak LLM); LLM hanya membantu kalimat yang belum dikenali.
 */
export interface ParseReplyResult {
  reply: ParsedReply | null;
  source: "fallback" | "llm";
}

export async function parseReplyWithSource(
  text: string,
  options: ParseReplyOptions = {},
): Promise<ParseReplyResult> {
  const reference = options.referencePricePerKg;
  const deterministic = parseReplyFallback(text, reference);
  if (deterministic) return { reply: deterministic, source: "fallback" };
  const normalized = normalizeIndonesianChat(text);
  if (QUESTION_WORDS.test(normalized) && !NEGO_WORDS.test(normalized)) {
    return { reply: null, source: "fallback" };
  }

  const useLlm = options.llm !== null && (options.llm !== undefined || hasLlmKey());
  if (!useLlm) return { reply: null, source: "fallback" };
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
    if (!parsed.success) return { reply: null, source: "llm" };
    // Guardrail: klaim izin pelelang tidak boleh berubah jadi accept.
    if (parsed.data.action === "accept" && CLAIM_WORDS.test(normalizeIndonesianChat(text))) {
      return { reply: null, source: "llm" };
    }
    return { reply: validateReply(parsed.data, reference), source: "llm" };
  } catch (error) {
    console.warn(
      "parseReply: LLM gagal, memakai hasil deterministik kosong:",
      error instanceof Error ? error.message : String(error),
    );
    return { reply: null, source: "fallback" };
  }
}

export async function parseReply(
  text: string,
  options: ParseReplyOptions = {},
): Promise<ParsedReply | null> {
  return (await parseReplyWithSource(text, options)).reply;
}
