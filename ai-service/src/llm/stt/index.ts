import { env, liveEnv } from "../../config/env";
import { GroqStt, groqSttConfig } from "./groq";
import type { SttPort, SttProvider, SttStatus } from "./ports";
import { TinyAsrStt } from "./tinyasr";

export type { SttPort, SttProvider, SttStatus } from "./ports";
export { GroqStt } from "./groq";
export { TinyAsrStt } from "./tinyasr";
export { normalizeTranscript } from "./normalize";

/** Provider STT aktif: TINYASR lokal (default) atau Groq cloud (fallback). */
export function sttProvider(): SttProvider {
  return (liveEnv("STT_PROVIDER") ?? env.STT_PROVIDER) === "groq" ? "groq" : "tinyasr";
}

let tinyasr: TinyAsrStt | null = null;

/** Ambil implementasi SttPort aktif; TinyASR memakai singleton (model dimuat sekali). */
export function createStt(): SttPort {
  if (sttProvider() === "groq") return new GroqStt();
  tinyasr ??= new TinyAsrStt();
  return tinyasr;
}

/** Ringkasan provider + model STT untuk endpoint /health. */
export function sttStatus(): SttStatus {
  if (sttProvider() === "groq") return { provider: "groq", model: groqSttConfig().model };
  const lang = liveEnv("TINYASR_LANG") ?? env.TINYASR_LANG;
  return { provider: "tinyasr", model: `tinyasr-${lang}` };
}
