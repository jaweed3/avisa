import type { Grade, Ice } from "../types/api";

const WINDOW_MINUTES: Record<Grade, number> = { A: 6 * 60, B: 4 * 60 };
const ICE_PENALTY: Record<Ice, number> = { aman: 0, menipis: 30, habis: 90 };

export function formatRupiah(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatKg(value: number): string {
  return `${Number(value.toFixed(1)).toLocaleString("id-ID")} kg`;
}

export function formatDateTimeWib(iso: string): string {
  return new Date(iso).toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function remainingFreshnessMinutes(
  grade: Grade,
  ice: Ice,
  landedAtIso: string,
  nowMs = Date.now(),
): number {
  const elapsed = (nowMs - new Date(landedAtIso).getTime()) / 60_000;
  return Math.max(0, Math.round(WINDOW_MINUTES[grade] - elapsed - ICE_PENALTY[ice]));
}

export function freshnessUrgency(minutesLeft: number): "kritis" | "segera" | "aman" {
  if (minutesLeft <= 60) return "kritis";
  if (minutesLeft <= 180) return "segera";
  return "aman";
}

export function formatCountdown(deadlineIso: string, nowMs: number): string {
  const diffSec = Math.floor((new Date(deadlineIso).getTime() - nowMs) / 1000);
  if (diffSec <= 0) return "Kedaluwarsa";
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function shortCode(id: string): string {
  return `#${id.slice(0, 6)}`;
}
