import { hasLlmKey, OpenAiCompatibleClient } from "../../infra/llm/client";
import { parseIntakeFallback, parseLlmBatches, type ParseResult } from "./parse";

/** Parse intake: LLM kalau key ada, fallback regex deterministik kalau mati/gagal. */
export async function parseIntake(text: string): Promise<ParseResult> {
  if (!hasLlmKey()) return parseIntakeFallback(text);
  try {
    const llm = new OpenAiCompatibleClient();
    const reply = await llm.chat(
      [
        {
          role: "system",
          content:
            'Ubah input pelelang jadi JSON array batch: [{"species":string,"kg":number,' +
            '"grade":"A"|"B","ice":"aman"|"menipis"|"habis"}]. Jawab JSON saja.',
        },
        { role: "user", content: text },
      ],
      [],
    );
    const json = reply.text.slice(reply.text.indexOf("["), reply.text.lastIndexOf("]") + 1);
    return { batches: parseLlmBatches(JSON.parse(json)), warnings: [], source: "llm" };
  } catch {
    const fallback = parseIntakeFallback(text);
    fallback.warnings.push(
      "LLM gagal, hasil dari fallback deterministik, cek angka sebelum konfirmasi.",
    );
    return fallback;
  }
}
