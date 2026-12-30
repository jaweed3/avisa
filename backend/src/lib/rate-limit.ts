import { RateLimitError } from "../shared/errors";

export interface RateLimitResult {
  allowed: boolean;
  retryAfterMs: number;
  remaining: number;
}

/**
 * Rate limiter sliding-window in-memory. Cukup untuk satu instance backend
 * (deploy demo satu proses); antarmukanya sengaja sederhana supaya gampang
 * diganti Redis kalau nanti multi-instance.
 */
const buckets = new Map<string, number[]>();
const counters = new Map<string, number>();

export function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): RateLimitResult {
  const hits = (buckets.get(key) ?? []).filter((at) => now - at < windowMs);
  if (hits.length >= limit) {
    buckets.set(key, hits);
    const oldest = hits[0] ?? now;
    return { allowed: false, retryAfterMs: Math.max(0, windowMs - (now - oldest)), remaining: 0 };
  }
  hits.push(now);
  buckets.set(key, hits);
  return { allowed: true, retryAfterMs: 0, remaining: limit - hits.length };
}

export function consumeRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  message?: string,
  now = Date.now(),
): RateLimitResult {
  const result = rateLimit(key, limit, windowMs, now);
  if (!result.allowed) {
    const seconds = Math.max(1, Math.ceil(result.retryAfterMs / 1000));
    throw new RateLimitError(
      message ?? `Terlalu banyak permintaan. Coba lagi dalam ${seconds} detik.`,
    );
  }
  return result;
}

/** Tolak kalau jumlah hit pada kunci itu mencapai batas (tanpa menambah hit). */
export function isRateLimited(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): boolean {
  const hits = (buckets.get(key) ?? []).filter((at) => now - at < windowMs);
  buckets.set(key, hits);
  return hits.length >= limit;
}

export function recordRateLimitHit(key: string, now = Date.now()): void {
  const hits = buckets.get(key) ?? [];
  hits.push(now);
  buckets.set(key, hits);
}

export function clearRateLimit(key: string): void {
  buckets.delete(key);
}

/** Penghitung harian per kunci (mis. jumlah run agent per user per hari). */
export function takeDailyQuota(
  key: string,
  limit: number,
  now = new Date(),
): { allowed: boolean; used: number } {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const fullKey = `${key}:${day}`;
  const used = counters.get(fullKey) ?? 0;
  if (used >= limit) return { allowed: false, used };
  counters.set(fullKey, used + 1);
  return { allowed: true, used: used + 1 };
}

/** Test helper: kosongkan semua bucket & counter. */
export function resetRateLimits(): void {
  buckets.clear();
  counters.clear();
}
