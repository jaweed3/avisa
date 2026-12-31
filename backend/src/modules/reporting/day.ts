/**
 * Tanggal operasional Avisa mengikuti Asia/Jakarta (WIB), bukan UTC server.
 * Semua perhitungan "hari ini" di laporan lewat modul ini supaya satu definisi.
 */

const JAKARTA_TIME_ZONE = "Asia/Jakarta";
const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const dateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: JAKARTA_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Kunci tanggal operasional ("YYYY-MM-DD") untuk satu instant. */
export function jakartaDateKey(date: Date): string {
  return dateKeyFormatter.format(date);
}

function parseDateKey(dateKey: string): { year: number; month: number; day: number } | null {
  const match = DATE_KEY_RE.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  // Tolak tanggal yang tidak ada di kalender (mis. 2026-02-31).
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidDateKey(dateKey: string): boolean {
  return parseDateKey(dateKey) !== null;
}

/**
 * Batas hari operasional Asia/Jakarta sebagai instant UTC untuk satu kunci
 * tanggal. `null` kalau kunci tanggalnya tidak valid.
 */
export function jakartaDayRangeOfKey(dateKey: string): { start: Date; end: Date } | null {
  if (!isValidDateKey(dateKey)) return null;
  const start = new Date(`${dateKey}T00:00:00+07:00`);
  if (Number.isNaN(start.getTime())) return null;
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}
