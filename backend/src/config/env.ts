import { z } from "zod";

const booleanFlag = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => {
      if (v === undefined || v === "") return fallback;
      return v !== "0" && v.toLowerCase() !== "false";
    });

const envSchema = z.object({
  DATABASE_URL: z.string().min(1).default("mysql://avisa:avisa_dev@localhost:3306/avisa"),
  BETTER_AUTH_SECRET: z
    .string()
    .min(16, "BETTER_AUTH_SECRET minimal 16 karakter.")
    .default("avisa-dev-secret-ganti-di-produksi-32chars"),
  BETTER_AUTH_URL: z.string().url().default("http://localhost:3000"),
  CORS_ORIGINS: z
    .string()
    .default("http://localhost:5173")
    .transform((v) =>
      v
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  AUTO_MIGRATE: booleanFlag(true),
  DEMO_SEED_AUTH: booleanFlag(true),
  PORT: z.coerce.number().int().positive().default(3000),
  LLM_BASE_URL: z.string().url().default("https://api.groq.com/openai/v1"),
  LLM_API_KEY: z.string().default(""),
  LLM_MODEL: z.string().min(1).default("openai/gpt-oss-20b"),
  STT_MODEL: z.string().min(1).default("whisper-large-v3-turbo"),
  WA_MODE: z.enum(["simulated", "baileys"]).default("simulated"),
  WA_AUTH_DIR: z.string().min(1).default(".wa-auth"),
  WA_PELELANG_PHONE: z.string().default(""),
  WA_SEND_INTERVAL_MS: z.coerce.number().int().positive().default(1500),
  WA_REMINDER_MINUTES: z.coerce.number().int().positive().default(15),
  SCHEDULER: booleanFlag(true),
  SCHEDULER_INTERVAL_MS: z.coerce.number().int().positive().default(15000),
});

export type AppEnv = z.output<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  return envSchema.parse(source);
}

export const env = loadEnv();
