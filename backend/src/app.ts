import { cors } from "@elysiajs/cors";
import { Elysia } from "elysia";
import { ZodError } from "zod";
import { env } from "./config/env";
import { getAuth } from "./lib/auth";
import { clearRateLimit, isRateLimited, recordRateLimitHit } from "./lib/rate-limit";
import { RATE_LIMITS } from "./lib/rate-limit-policy";
import { fail } from "./lib/response";
import { apiRoutes } from "./routes";
import { AppError, RateLimitError } from "./shared/errors";

const MAX_BODY_BYTES = 10 * 1024 * 1024;

function clientIp(request: Request): string {
  // Di belakang Cloudflare Tunnel, cf-connecting-ip diisi Cloudflare sendiri;
  // x-forwarded-for bisa dipalsukan klien bila backend terjangkau langsung.
  return (
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "local"
  );
}

/** Header keamanan untuk semua respons API (anti sniffing, framing, bocor referrer). */
const SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
};

/** Kunci rate limit login: IP + email (dinormalisasi) supaya brute force satu akun tertahan. */
function signInKey(request: Request, email: string): string {
  return `signin:${clientIp(request)}:${email.trim().toLowerCase() || "unknown"}`;
}

export function createApp() {
  return new Elysia({ serve: { maxRequestBodySize: MAX_BODY_BYTES } })
    .onRequest(({ set }) => {
      Object.assign(set.headers, SECURITY_HEADERS);
    })
    .use(
      cors({
        origin: env.CORS_ORIGINS,
        credentials: true,
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key"],
      }),
    )
    .onError(({ error, set }) => {
      if (error instanceof AppError) {
        set.status = error.httpStatus;
        return fail(error.message, error.code, error.errors);
      }
      if (error instanceof ZodError) {
        set.status = 400;
        return fail(
          "Validasi gagal pada input yang dikirim.",
          "VALIDATION_ERROR",
          error.issues.map((issue) => ({
            field: issue.path.join(".") || "body",
            message: issue.message,
          })),
        );
      }
      console.error("[backend]", error);
      set.status = 500;
      return fail("Terjadi kesalahan internal pada server.", "INTERNAL_ERROR");
    })
    .all("/api/auth/*", async ({ request }) => {
      const url = new URL(request.url);
      const isSignIn = request.method === "POST" && url.pathname === "/api/auth/sign-in/email";
      if (!isSignIn) return getAuth().handler(request);

      let email = "";
      try {
        const payload = (await request.clone().json()) as { email?: unknown };
        email = typeof payload.email === "string" ? payload.email : "";
      } catch {
        // body bukan JSON: biarkan handler auth yang menolak
      }
      const key = signInKey(request, email);
      if (
        isRateLimited(key, RATE_LIMITS.signInFailures.limit, RATE_LIMITS.signInFailures.windowMs)
      ) {
        throw new RateLimitError("Terlalu banyak percobaan login gagal. Coba lagi nanti.");
      }
      const response = await getAuth().handler(request);
      if (response.status >= 400) recordRateLimitHit(key);
      else clearRateLimit(key);
      return response;
    })
    .use(apiRoutes);
}
