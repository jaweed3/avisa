import { RateLimitError } from "../shared/errors";
import { consumeRateLimit, takeDailyQuota } from "./rate-limit";

/** Batas permintaan per aktor. Nilai sengaja longgar untuk demo, ketat untuk penyalahgunaan. */
export const RATE_LIMITS = {
  signInFailures: { limit: 5, windowMs: 15 * 60_000 },
  intake: { limit: 30, windowMs: 60_000 },
  expire: { limit: 30, windowMs: 60_000 },
  agentRun: { limit: 10, windowMs: 5 * 60_000 },
  inboundMessage: { limit: 20, windowMs: 60_000 },
  /** Foto nota via WhatsApp: OCR + LLM dibatasi per nomor, di luar batas pesan biasa. */
  waImage: { limit: 5, windowMs: 60_000 },
  guide: { limit: 20, windowMs: 60_000 },
} as const;

export const AGENT_MAX_CONCURRENT_RUNS = 3;

export interface RateActor {
  role: string;
  userId: string;
}

export function actorRateKey(actor: RateActor, bucket: string): string {
  return `${bucket}:${actor.role}:${actor.userId}`;
}

export function enforceActorRate(
  actor: RateActor,
  bucket: keyof typeof RATE_LIMITS,
  message?: string,
): void {
  const rule = RATE_LIMITS[bucket];
  consumeRateLimit(actorRateKey(actor, bucket), rule.limit, rule.windowMs, message);
}

/** Kuota harian run agent per user: mengembalikan sisa kuota setelah dipakai. */
export function takeAgentDailyQuota(actor: RateActor, dailyMax: number): void {
  const result = takeDailyQuota(`agent-daily:${actor.role}:${actor.userId}`, dailyMax);
  if (!result.allowed) {
    throw new RateLimitError(
      `Kuota harian run agent habis (${dailyMax} run/hari). Coba lagi besok.`,
      "BUDGET_EXCEEDED",
    );
  }
}
