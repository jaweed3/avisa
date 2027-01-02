import { env, liveEnv } from "../../config/env";
import { GroqStt, groqSttConfig } from "./groq";
import type { SttPort, SttProvider, SttStatus } from "./ports";
import { TinyAsrStt } from "./tinyasr";

export type { SttPort, SttProvider, SttStatus } from "./ports";
export { GroqStt } from "./groq";
export { TinyAsrStt } from "./tinyasr";
export { normalizeTranscript } from "./normalize";

/**
 * STT dengan fallback otomatis: provider utama dicoba dulu, kegagalan atau
 * transkrip kosong diteruskan ke provider cadangan. Lahir dari insiden
 * 2027-01-02, model TinyASR belum terunduh di server dan voice note mati
 * total padahal kunci Groq tersedia.
 */
export class FallbackStt implements SttPort {
  constructor(
    private readonly primary: SttPort,
    private readonly fallback: SttPort | null,
  ) {}

  async transcribe(audio: Blob, filename: string): Promise<string> {
    try {
      const text = await this.primary.transcribe(audio, filename);
      if (text.trim() || !this.fallback) return text;
      console.warn("STT utama mengembalikan transkrip kosong, mencoba fallback.");
    } catch (error) {
      if (!this.fallback) throw error;
      console.warn(
        `STT utama gagal (${error instanceof Error ? error.message : String(error)}), mencoba fallback.`,
      );
    }
    return this.fallback.transcribe(audio, filename);
  }
}

/** Provider STT aktif: TINYASR lokal (default) atau Groq cloud (fallback). */
export function sttProvider(): SttProvider {
  return (liveEnv("STT_PROVIDER") ?? env.STT_PROVIDER) === "groq" ? "groq" : "tinyasr";
}

let tinyasr: TinyAsrStt | null = null;
let fallbackStt: FallbackStt | null = null;

/** Ambil implementasi SttPort aktif; TinyASR memakai singleton (model dimuat sekali). */
export function createStt(): SttPort {
  if (sttProvider() === "groq") return new GroqStt();
  tinyasr ??= new TinyAsrStt();
  // Fallback Groq hanya bila kuncinya memang terpasang.
  fallbackStt ??= new FallbackStt(tinyasr, groqSttConfig().apiKey ? new GroqStt() : null);
  return fallbackStt;
}

/** Ringkasan provider + model STT untuk endpoint /health. */
export function sttStatus(): SttStatus {
  if (sttProvider() === "groq") return { provider: "groq", model: groqSttConfig().model };
  const lang = liveEnv("TINYASR_LANG") ?? env.TINYASR_LANG;
  return { provider: "tinyasr", model: `tinyasr-${lang}` };
}
