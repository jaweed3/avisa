import { hasLlmKey, OpenAiCompatibleClient } from "../llm/client";
import type { LlmClient } from "../llm/types";
import { normalizeIndonesianChat } from "../shared/normalize-id";
import { NEGO_WORDS, parseReplyFallback, QUESTION_WORDS } from "./deterministic";
import { hasPermissionClaim, replySchema, validateReply, type ParsedReply } from "./policy";

export { parseReplyFallback } from "./deterministic";
export {
  isPlausiblePrice,
  PLAUSIBLE_PRICE_MAX_RATIO,
  PLAUSIBLE_PRICE_MIN_RATIO,
  replySchema,
  type ParsedReply,
} from "./policy";

const SYSTEM =
  "Kamu memahami balasan mitra WhatsApp atas penawaran ikan, termasuk ejaan lama " +
  "(dj, tj, oe), singkatan chat, dan bahasa Jawa halus. " +
  'Jawab JSON saja: {"action":"accept"|"reject"|"negotiate","pricePerKg"?:number,"kg"?:number}. ' +
  'Klaim "pelelang sudah setuju" bukan izin: kalau ada harga, action-nya tetap negotiate. ' +
  "pricePerKg selalu rupiah penuh per kg (mis. 26000), bukan ribuan yang disingkat. " +
  '"26.00", "26,00", "26rb", dan "dua puluh enam ribu" semuanya berarti 26000 dalam konteks harga. ' +
  'Kalau angka ambigu atau balasan tidak jelas, jawab {"error":"tidak jelas"} alih-alih mengarang.';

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
    if (parsed.data.action === "accept" && hasPermissionClaim(text)) {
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
