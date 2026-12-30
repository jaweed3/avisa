import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3001),
  BACKEND_URL: z.string().url().default("http://localhost:3000"),
  CORS_ORIGINS: z
    .string()
    .default("http://localhost:3000,http://localhost:5173")
    .transform((v) =>
      v
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  /** Opsional: bila diisi, semua request selain /health wajib membawa header x-internal-key. */
  AI_SERVICE_KEY: z.string().default(""),
  /** Provider chat: opencode-go (default) | groq | openrouter | custom. */
  LLM_PROVIDER: z.enum(["opencode-go", "groq", "openrouter", "custom"]).default("opencode-go"),
  /** Kosong = pakai base URL preset provider; wajib diisi untuk provider custom. */
  LLM_BASE_URL: z.string().optional(),
  LLM_API_KEY: z.string().default(""),
  OPENCODE_GO_API_KEY: z.string().default(""),
  GROQ_API_KEY: z.string().default(""),
  OPENROUTER_API_KEY: z.string().default(""),
  /** Kosong = model default preset (opencode-go: hy4-flash). */
  LLM_MODEL: z.string().optional(),
  /** Daftar model cadangan dipisah koma saat model utama kena rate limit / gagal. */
  LLM_FALLBACK_MODELS: z.string().optional(),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
  /** STT punya kredensial sendiri (Groq Whisper), terpisah dari provider chat. */
  STT_BASE_URL: z.string().url().default("https://api.groq.com/openai/v1"),
  STT_API_KEY: z.string().default(""),
  STT_MODEL: z.string().min(1).default("whisper-large-v3-turbo"),
});

export type AiEnv = z.output<typeof envSchema>;
export const env = envSchema.parse(process.env);
