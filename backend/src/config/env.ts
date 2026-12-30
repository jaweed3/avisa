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
  DB_HOST: z.string().min(1).default("127.0.0.1"),
  DB_PORT: z.coerce.number().int().positive().default(3306),
  DB_NAME: z.string().min(1).default("avisa"),
  DB_USER: z.string().min(1).default("avisa"),
  DB_PASSWORD: z.string().default(""),
  DB_ALLOW_PUBLIC_KEY_RETRIEVAL: booleanFlag(false),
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
  /** Endpoint service AI terpisah (ai-service/). */
  AI_SERVICE_URL: z.string().url().default("http://localhost:3001"),
  AI_SERVICE_KEY: z.string().default(""),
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
