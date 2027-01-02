import { createHmac, timingSafeEqual } from "node:crypto";
import { env, liveEnv } from "../../../config/env";

/** Base URL server WAHA tanpa trailing slash. */
export function wahaBaseUrl(): string {
  return (liveEnv("WAHA_BASE_URL") ?? env.WAHA_BASE_URL).replace(/\/+$/, "");
}

/** API key WAHA untuk header X-Api-Key (opsional di dev, wajib >= 32 char di prod). */
export function wahaApiKey(): string {
  return liveEnv("WAHA_API_KEY") ?? env.WAHA_API_KEY;
}

/** Nama sesi WAHA (WAHA Core mendukung sesi default). */
export function wahaSession(): string {
  return liveEnv("WAHA_SESSION") ?? env.WAHA_SESSION;
}

/** Secret HMAC-SHA512 webhook WAHA (header X-Webhook-Hmac). */
export function wahaWebhookSecret(): string {
  return liveEnv("WAHA_WEBHOOK_SECRET") ?? env.WAHA_WEBHOOK_SECRET;
}

/** Header autentikasi standar untuk panggilan keluar ke WAHA API. */
export function wahaHeaders(extra?: Record<string, string>): Record<string, string> {
  const apiKey = wahaApiKey();
  return {
    ...(apiKey ? { "X-Api-Key": apiKey } : {}),
    ...extra,
  };
}

/** Verifikasi signature X-Webhook-Hmac (HMAC-SHA512 hex) dengan timingSafeEqual. */
export function verifyWahaHmac(rawBody: string, signatureHex: string, secret: string): boolean {
  const cleanSig = signatureHex.trim().toLowerCase();
  if (!cleanSig || !secret) return false;
  const expected = createHmac("sha512", secret).update(rawBody).digest("hex");
  const actualBuf = Buffer.from(cleanSig, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}
