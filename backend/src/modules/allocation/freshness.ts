import type { Grade, Ice } from "../../shared/schemas";

export interface FreshBatch {
  grade: Grade;
  ice: Ice;
  landedAt: Date;
}

const WINDOW_MINUTES: Record<Grade, number> = { A: 6 * 60, B: 4 * 60 };
const ICE_PENALTY: Record<Ice, number> = { aman: 0, menipis: 30, habis: 90 };

export function remainingMinutes(batch: FreshBatch, now: Date): number {
  const elapsed = (now.getTime() - batch.landedAt.getTime()) / 60_000;
  return Math.max(0, Math.round(WINDOW_MINUTES[batch.grade] - elapsed - ICE_PENALTY[batch.ice]));
}

export function urgency(batch: FreshBatch, now: Date): "kritis" | "segera" | "aman" {
  const left = remainingMinutes(batch, now);
  return left <= 60 ? "kritis" : left <= 180 ? "segera" : "aman";
}

/**
 * Jendela kesegaran batch sudah habis: mutunya sudah turun, jadi batch grade A
 * tidak layak lagi ditawarkan sebagai grade A.
 */
export function isStale(batch: FreshBatch, now: Date): boolean {
  return remainingMinutes(batch, now) <= 0;
}

export function byUrgency<T extends FreshBatch>(batches: T[], now: Date): T[] {
  return [...batches].sort((a, b) => remainingMinutes(a, now) - remainingMinutes(b, now));
}
