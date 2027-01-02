import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.string().default("development"),
  /** Bind address: default loopback supaya ai-service tidak terbuka ke jaringan. */
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().positive().default(3001),
  BACKEND_URL: z.string().url().default("http://localhost:3000"),
  /** Batas waktu satu panggilan tool ke backend (ms). */
  BACKEND_TIMEOUT_MS: z.coerce.number().int().positive().max(120_000).default(15_000),
  CORS_ORIGINS: z
    .string()
    .default("http://localhost:3000")
    .transform((v) =>
      v
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  /** Bila diisi, semua request selain /health wajib membawa header x-internal-key. */
  AI_SERVICE_KEY: z.string().default(""),
  /** Provider chat: opencode-go (default) | nararouter | groq | openrouter | custom. */
  LLM_PROVIDER: z
    .enum(["opencode-go", "nararouter", "groq", "openrouter", "custom"])
    .default("opencode-go"),
  /** Kosong = pakai base URL preset provider; wajib diisi untuk provider custom. */
  LLM_BASE_URL: z.string().optional(),
  LLM_API_KEY: z.string().default(""),
  OPENCODE_GO_API_KEY: z.string().default(""),
  NARAROUTER_API_KEY: z.string().default(""),
  GROQ_API_KEY: z.string().default(""),
  OPENROUTER_API_KEY: z.string().default(""),
  /** Kosong = model default preset (opencode-go: hy4-flash). */
  LLM_MODEL: z.string().optional(),
  /** Daftar model cadangan dipisah koma saat model utama kena rate limit / gagal. */
  LLM_FALLBACK_MODELS: z.string().optional(),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
  /** Provider STT: "tinyasr" lokal in-process WASM (default) atau "groq" cloud Whisper. */
  STT_PROVIDER: z.enum(["tinyasr", "groq"]).default("tinyasr"),
  /** Folder model TinyASR (tinyasr.wasm, id-ms.tzf, silero_vad.onnx). Kosong = models/tinyasr. */
  TINYASR_MODEL_DIR: z.string().default(""),
  /** Nama file model TinyASR; kosong = otomatis (id/ms -> id-ms.tzf). */
  TINYASR_MODEL_FILE: z.string().default(""),
  /** Kode bahasa TinyASR (satu bahasa per transkripsi). */
  TINYASR_LANG: z.string().min(2).default("id"),
  /** Lebar beam full-context TinyASR (0 = default pustaka 4; 1 = greedy tercepat). */
  TINYASR_BEAM: z.coerce.number().int().nonnegative().max(16).default(4),
  /** Teks context biasing (glossary) TinyASR; kosong = glossary domain Avisa bawaan. */
  TINYASR_CONTEXT: z.string().default(""),
  /** Kredensial Groq Whisper untuk STT cloud (hanya bila STT_PROVIDER=groq). */
  STT_BASE_URL: z.string().url().default("https://api.groq.com/openai/v1"),
  STT_API_KEY: z.string().default(""),
  STT_MODEL: z.string().min(1).default("whisper-large-v3-turbo"),
  /** Base URL llama.cpp lokal yang melayani OCR GLM-OCR (endpoint OpenAI-compatible). */
  OCR_BASE_URL: z.string().url().default("http://127.0.0.1:8090"),
  /** Nama model yang dikirim ke llama-server; server mengabaikannya, dipakai untuk log. */
  OCR_MODEL: z.string().min(1).default("GLM-OCR"),
  /** Batas waktu satu panggilan OCR (ms). */
  OCR_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
});
export const env = envSchema.parse(process.env);

/**
 * Fail-closed di produksi: ai-service tidak boleh jalan tanpa internal key,
 * dan tidak boleh menerima CORS dari origin publik sembarangan.
 */
export function assertSafeRuntimeConfig(
  source: { NODE_ENV?: string; AI_SERVICE_KEY?: string } = process.env,
): void {
  if (source.NODE_ENV !== "production") return;
  const key = source.AI_SERVICE_KEY ?? "";
  if (key.length < 32) {
    throw new Error(
      "Konfigurasi produksi tidak aman: AI_SERVICE_KEY wajib diisi minimal 32 karakter.",
    );
  }
}

/** Nilai env yang dibaca saat pemanggilan (test boleh mengubah process.env saat runtime). */
export function liveEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw ? raw : undefined;
}

/** Nilai env pertama yang terisi dari daftar nama. */
export function liveEnvFirst(names: string[]): string {
  for (const name of names) {
    const value = liveEnv(name);
    if (value) return value;
  }
  return "";
}

/** Angka env positif dengan fallback nilai env skema. */
export function liveEnvNumber(name: string, fallback: number): number {
  const value = Number(liveEnv(name) ?? fallback);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}
