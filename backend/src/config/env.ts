import { z } from "zod";

const booleanFlag = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => {
      if (v === undefined || v === "") return fallback;
      return v !== "0" && v.toLowerCase() !== "false";
    });

export const DEV_AUTH_SECRET = "avisa-dev-secret-ganti-di-produksi-32chars";

const WEAK_PASSWORD_RE = /^(demo|password|admin|avisa|qwerty|test)\d*$/i;

const envSchema = z
  .object({
    NODE_ENV: z.string().default("development"),
    DB_HOST: z.string().min(1).default("127.0.0.1"),
    DB_PORT: z.coerce.number().int().positive().default(3306),
    DB_NAME: z.string().min(1).default("avisa"),
    DB_USER: z.string().min(1).default("avisa"),
    DB_PASSWORD: z.string().default(""),
    DB_ALLOW_PUBLIC_KEY_RETRIEVAL: booleanFlag(false),
    BETTER_AUTH_SECRET: z
      .string()
      .min(16, "BETTER_AUTH_SECRET minimal 16 karakter.")
      .default(DEV_AUTH_SECRET),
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
    /** Mode demo: 1 = ikut seed mitra demo saat start. Wajib 0 di produksi. */
    DEMO_SEED_AUTH: booleanFlag(false),
    /** Nama tampilan akun TPI/pelelang pertama dari env. */
    SEED_TPI_NAME: z
      .string()
      .trim()
      .max(120, "SEED_TPI_NAME maksimal 120 karakter.")
      .default("Pelelang TPI")
      .transform((v) => (v === "" ? "Pelelang TPI" : v)),
    /** Email akun TPI/pelelang pertama (login email+password sekaligus Google OAuth). */
    SEED_TPI_EMAIL: z
      .string()
      .trim()
      .toLowerCase()
      .default("")
      .refine((v) => v === "" || z.email().safeParse(v).success, {
        message: "SEED_TPI_EMAIL harus berupa alamat email yang valid.",
      }),
    /** Sandi akun TPI/pelelang pertama. Tidak di-trim agar spasi yang disengaja tetap utuh. */
    SEED_TPI_PASSWORD: z
      .string()
      .default("")
      .refine((v) => v === "" || (v.trim().length > 0 && v.length >= 8), {
        message: "SEED_TPI_PASSWORD minimal 8 karakter (sesuai batas Better Auth).",
      }),
    /** Sandi bersama 7 akun mitra demo (db:seed:demo / DEMO_SEED_AUTH=1). Wajib kosong di produksi. */
    DEMO_MITRA_PASSWORD: z
      .string()
      .default("")
      .refine((v) => v === "" || (v.trim().length > 0 && v.length >= 8), {
        message: "DEMO_MITRA_PASSWORD minimal 8 karakter (sesuai batas Better Auth).",
      }),
    /** Google OAuth (Better Auth socialProviders). Kosong = login Google nonaktif. */
    GOOGLE_CLIENT_ID: z.string().default(""),
    GOOGLE_CLIENT_SECRET: z.string().default(""),
    /** Basis URL publik frontend untuk link undangan mitra. */
    PUBLIC_APP_URL: z.string().url().default("http://localhost:5173"),
    PORT: z.coerce.number().int().positive().default(3000),
    /** Bind address. Default loopback: publik hanya lewat tunnel/reverse proxy. */
    HOST: z.string().min(1).default("127.0.0.1"),
    /** Endpoint service AI terpisah (ai-service/). */
    AI_SERVICE_URL: z.string().url().default("http://localhost:3001"),
    AI_SERVICE_KEY: z.string().default(""),
    /** Object storage S3-compatible (RustFS lokal via docker-compose.dev.yml). */
    S3_ENDPOINT: z.string().url().default("http://127.0.0.1:9000"),
    S3_REGION: z.string().min(1).default("us-east-1"),
    S3_BUCKET: z.string().min(1).default("avisa"),
    S3_ACCESS_KEY_ID: z.string().default(""),
    S3_SECRET_ACCESS_KEY: z.string().default(""),
    S3_VIRTUAL_HOSTED_STYLE: booleanFlag(false),
    S3_PUBLIC_URL: z.string().default(""),
    WA_MODE: z.enum(["simulated", "waha"]).default("simulated"),
    /** Alamat HTTP server WAHA (engine GOWS). Dev host :3008, prod internal http://waha:3000. */
    WAHA_BASE_URL: z.string().url().default("http://127.0.0.1:3008"),
    /** Nama sesi WAHA (WAHA Core gratis mendukung sesi default). */
    WAHA_SESSION: z.string().min(1).default("default"),
    /** API key WAHA (header X-Api-Key). Wajib >= 32 karakter di produksi saat WA_MODE=waha. */
    WAHA_API_KEY: z.string().default(""),
    /** Secret HMAC-SHA512 webhook WAHA (header X-Webhook-Hmac). Wajib >= 32 karakter di prod saat WA_MODE=waha. */
    WAHA_WEBHOOK_SECRET: z.string().default(""),
    /** Nomor WhatsApp pelelang; boleh beberapa nomor dipisah koma. */
    WA_PELELANG_PHONE: z.string().default(""),
    WA_SEND_INTERVAL_MS: z.coerce.number().int().positive().default(1500),
    /** Token bot Telegram dari BotFather. Kosong = kanal Telegram mati bersih. */
    TELEGRAM_BOT_TOKEN: z.string().default(""),
    /** Kill switch Telegram; kanal hanya hidup bila token terisi dan ini tidak 0. */
    TELEGRAM_ENABLED: booleanFlag(true),
    WA_REMINDER_MINUTES: z.coerce.number().int().positive().default(15),
    /** Kill switch foto nota via WhatsApp (OCR GLM-OCR). 0 = foto dibalas tidak dilayani. */
    WA_IMAGE_ENABLED: booleanFlag(true),
    /** Batas harian (Asia/Jakarta) foto nota yang di-OCR per nomor WhatsApp. */
    WA_IMAGE_DAILY_MAX: z.coerce.number().int().positive().default(30),
    SCHEDULER: booleanFlag(true),
    SCHEDULER_INTERVAL_MS: z.coerce.number().int().positive().default(15000),
    /** Kill switch agent: 0 = /api/agent/run mati (503). */
    AGENT_ENABLED: booleanFlag(true),
    /** Batas harian (Asia/Jakarta) run agent per user. */
    AGENT_DAILY_MAX_RUNS: z.coerce.number().int().positive().default(200),
    /** Retensi jejak agent di agent_trace (hari); 0 = tidak dibersihkan. */
    AGENT_TRACE_RETENTION_DAYS: z.coerce.number().int().nonnegative().default(30),
    /** Batas waktu reservasi stok deal terkunci (menit); 0 = tanpa batas waktu. */
    DEAL_HOLD_TIMEOUT_MINUTES: z.coerce.number().int().nonnegative().default(120),
    /** Umur piutang (hari) sebelum deal dianggap menunggak. */
    DEAL_OVERDUE_DAYS: z.coerce.number().int().positive().default(1),
    /** Cooldown pengingat pembayaran lewat tempo per mitra (hari). */
    PAYMENT_REMINDER_COOLDOWN_DAYS: z.coerce.number().int().positive().default(3),
    /** Deteksi mutu jatuh otomatis oleh scheduler (grade A -> B saat kesegaran habis). */
    AUTO_DOWNGRADE_ENABLED: booleanFlag(true),
    /** Kill switch inisiatif agent; 0 mematikan trigger tanpa mematikan scheduler. */
    AGENT_INITIATIVE: booleanFlag(true),
    /** Ambang sisa kesegaran batch kritis (menit). */
    CRITICAL_BATCH_THRESHOLD_MINUTES: z.coerce.number().int().positive().default(60),
    /** Cooldown peringatan batch kritis per batch (menit). */
    CRITICAL_BATCH_COOLDOWN_MINUTES: z.coerce.number().int().nonnegative().default(30),
    /** Batas alert inisiatif batch kritis per hari operasional. */
    CRITICAL_BATCH_DAILY_MAX: z.coerce.number().int().nonnegative().default(20),
    /** Ambang tunggu keputusan nego sebelum diringkas ke LPI (menit). */
    PENDING_DECISION_WAIT_OFFER_DECIDE_MINUTES: z.coerce.number().int().nonnegative().default(15),
    /** Ambang tunggu permintaan mitra, tahanannya hidup 15 menit. */
    PENDING_DECISION_WAIT_REQUEST_DECIDE_MINUTES: z.coerce.number().int().nonnegative().default(10),
    /** Ambang tunggu batch kritis, alertnya hidup maksimal 15 menit. */
    PENDING_DECISION_WAIT_BATCH_RESCUE_MINUTES: z.coerce.number().int().nonnegative().default(10),
    /** Ambang tunggu rencana alokasi, pending konfirmasinya hidup 10 menit. */
    PENDING_DECISION_WAIT_ALLOCATION_APPROVE_MINUTES: z.coerce
      .number()
      .int()
      .nonnegative()
      .default(5),
    /** Cooldown satu ringkasan keputusan menggantung untuk LPI (menit). */
    PENDING_DECISION_DIGEST_COOLDOWN_MINUTES: z.coerce.number().int().nonnegative().default(30),
  })
  .superRefine((data, ctx) => {
    const hasEmail = data.SEED_TPI_EMAIL.length > 0;
    const hasPassword = data.SEED_TPI_PASSWORD.length > 0;
    if (hasEmail !== hasPassword) {
      ctx.addIssue({
        code: "custom",
        path: [hasEmail ? "SEED_TPI_PASSWORD" : "SEED_TPI_EMAIL"],
        message:
          "SEED_TPI_EMAIL dan SEED_TPI_PASSWORD wajib diisi berpasangan (atau kosongkan keduanya).",
      });
    }
  });

export type AppEnv = z.output<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  return envSchema.parse(source);
}

export const env = loadEnv();

/**
 * Fail-closed di produksi: tolak start kalau konfigurasi masih memakai nilai
 * pengembangan (secret default, akun demo, internal key kosong, CORS localhost).
 */
export function assertSafeRuntimeConfig(loaded: AppEnv = env): string[] {
  if (loaded.NODE_ENV !== "production") return [];
  const problems: string[] = [];
  if (loaded.BETTER_AUTH_SECRET === DEV_AUTH_SECRET || loaded.BETTER_AUTH_SECRET.length < 32) {
    problems.push("BETTER_AUTH_SECRET wajib diisi minimal 32 karakter (bukan default dev).");
  }
  if (loaded.DEMO_SEED_AUTH) {
    problems.push("DEMO_SEED_AUTH wajib 0 di produksi (jangan seeding akun demo).");
  }
  if (loaded.DEMO_MITRA_PASSWORD) {
    problems.push("DEMO_MITRA_PASSWORD wajib dikosongkan di produksi.");
  }
  if (
    loaded.SEED_TPI_PASSWORD &&
    (loaded.SEED_TPI_PASSWORD.length < 12 || WEAK_PASSWORD_RE.test(loaded.SEED_TPI_PASSWORD))
  ) {
    problems.push(
      "SEED_TPI_PASSWORD produksi wajib minimal 12 karakter dan tidak memakai pola kata sandi umum.",
    );
  }
  if (loaded.AI_SERVICE_KEY.length < 32) {
    problems.push("AI_SERVICE_KEY wajib diisi minimal 32 karakter di produksi.");
  }
  if (loaded.CORS_ORIGINS.some((origin) => /localhost|127\.0\.0\.1/.test(origin))) {
    problems.push("CORS_ORIGINS produksi tidak boleh berisi localhost/127.0.0.1.");
  }
  if (!loaded.DB_PASSWORD || loaded.DB_PASSWORD === "avisa_dev") {
    problems.push("DB_PASSWORD produksi tidak boleh kosong atau default dev.");
  }
  if (
    loaded.S3_ACCESS_KEY_ID === "avisa_dev" ||
    loaded.S3_ACCESS_KEY_ID === "rustfsadmin" ||
    loaded.S3_SECRET_ACCESS_KEY === "avisa_dev" ||
    loaded.S3_SECRET_ACCESS_KEY === "rustfsadmin"
  ) {
    problems.push(
      "Kredensial S3 produksi tidak boleh memakai default dev (avisa_dev/rustfsadmin).",
    );
  }
  if (loaded.S3_ACCESS_KEY_ID && loaded.S3_SECRET_ACCESS_KEY.length < 8) {
    problems.push("S3_SECRET_ACCESS_KEY minimal 8 karakter bila S3_ACCESS_KEY_ID diisi.");
  }
  if (loaded.WA_MODE === "waha") {
    if (loaded.WAHA_API_KEY.length < 32) {
      problems.push("WAHA_API_KEY wajib diisi minimal 32 karakter di produksi saat WA_MODE=waha.");
    }
    if (loaded.WAHA_WEBHOOK_SECRET.length < 32) {
      problems.push(
        "WAHA_WEBHOOK_SECRET wajib diisi minimal 32 karakter di produksi saat WA_MODE=waha.",
      );
    }
  }
  if (problems.length > 0) {
    throw new Error(`Konfigurasi produksi tidak aman:\n- ${problems.join("\n- ")}`);
  }
  return problems;
}

/** Nilai env dibaca saat pemanggilan (test boleh mengubah process.env di tengah jalan). */
export function liveEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw ? raw : undefined;
}

/** Angka env dengan fallback; nilai non-numerik kembali ke fallback. */
export function liveEnvNumber(name: string, fallback: number): number {
  const value = Number(liveEnv(name) ?? fallback);
  return Number.isFinite(value) ? value : fallback;
}

/** Kill switch foto nota via WhatsApp (dibaca saat panggilan; test boleh mengubah env). */
export function waImageEnabled(): boolean {
  const raw = liveEnv("WA_IMAGE_ENABLED");
  if (raw === undefined) return env.WA_IMAGE_ENABLED;
  return raw !== "0" && raw.toLowerCase() !== "false";
}

/** Batas harian foto nota per nomor WhatsApp (Asia/Jakarta). */
export function waImageDailyMax(): number {
  return Math.max(1, Math.floor(liveEnvNumber("WA_IMAGE_DAILY_MAX", env.WA_IMAGE_DAILY_MAX)));
}

/** Kill switch inisiatif agent; override test menang atas env. */
export function agentInitiativeEnabled(override?: boolean): boolean {
  if (override !== undefined) return override;
  const raw = liveEnv("AGENT_INITIATIVE");
  return raw === undefined || (raw !== "0" && raw.toLowerCase() !== "false");
}
