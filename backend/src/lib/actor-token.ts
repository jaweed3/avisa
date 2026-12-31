import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../config/env";
import type { UserRole } from "./auth-guard";

/**
 * Token aktor jarak pendek untuk aksi agent yang tidak lahir dari sesi cookie
 * (mis. pesan WhatsApp). Backend menandatangani identitas aktor; ai-service
 * meneruskannya apa adanya ke tiap tool call, dan backend memverifikasinya lagi
 * sebelum menjalankan aksi. Token hanya identitas: otorisasi tetap di requireRole.
 */
export const ACTOR_TOKEN_HEADER = "x-actor-token";

export interface ActorTokenPayload {
  userId: string;
  role: UserRole;
  partnerId: string | null;
  /** Kanal asal aksi: "web" (cookie sesi) atau "wa" (WhatsApp). */
  channel: "web" | "wa";
  /** Kedaluwarsa (epoch detik). */
  exp: number;
}

const TOKEN_VERSION = "v1";

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

function sign(body: string, secret: string): string {
  return createHmac("sha256", secret).update(body).digest("base64url");
}

export interface SignActorTokenOptions {
  channel?: "web" | "wa";
  ttlSeconds?: number;
  now?: Date;
}

export function signActorToken(
  actor: { userId: string; role: UserRole; partnerId: string | null },
  options: SignActorTokenOptions = {},
): string {
  const now = options.now ?? new Date();
  const ttlSeconds = options.ttlSeconds ?? 300;
  const payload: ActorTokenPayload = {
    userId: actor.userId,
    role: actor.role,
    partnerId: actor.partnerId,
    channel: options.channel ?? "wa",
    exp: Math.floor(now.getTime() / 1000) + ttlSeconds,
  };
  const body = `${TOKEN_VERSION}.${base64url(JSON.stringify(payload))}`;
  return `${body}.${sign(body, env.BETTER_AUTH_SECRET)}`;
}

/** Verifikasi tanda tangan + masa berlaku. Token rusak/kedaluwarsa → null. */
export function verifyActorToken(token: string, now: Date = new Date()): ActorTokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [version, encodedPayload, signature] = parts;
  if (version !== TOKEN_VERSION || !encodedPayload || !signature) return null;
  const body = `${version}.${encodedPayload}`;
  const expected = sign(body, env.BETTER_AUTH_SECRET);
  const given = Buffer.from(signature);
  const want = Buffer.from(expected);
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;

  let payload: ActorTokenPayload;
  try {
    payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as ActorTokenPayload;
  } catch {
    return null;
  }
  if (typeof payload.exp !== "number" || payload.exp * 1000 <= now.getTime()) return null;
  if (payload.role !== "pelelang" && payload.role !== "mitra") return null;
  if (typeof payload.userId !== "string" || payload.userId.length === 0) return null;
  if (payload.role === "mitra" && !payload.partnerId) return null;
  return payload;
}
