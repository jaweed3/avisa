import { getDb } from "../../db/client";
import { findDayClosing, insertDayClosing } from "../../db/repo/day-closings";
import { logEvent } from "../../db/repo/events";
import type { AuditContext } from "../../shared/agent";
import { ConflictError, ValidationError } from "../../shared/errors";
import { jakartaDateKey, jakartaDayRangeOfKey } from "./day";
import {
  buildDailyReport,
  reviveClosedReport,
  snapshotJson,
  type DailyReport,
} from "./report-builder";

/** Kode error database (termasuk yang dibungkus Drizzle) untuk deteksi duplikat. */
function errorCodeOf(error: unknown): string | null {
  let current: unknown = error;
  for (let depth = 0; depth < 3 && current; depth += 1) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string") return code;
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}

/**
 * Tutup hari operasional: bekukan laporan hari itu ke `day_closings`.
 * Satu tanggal hanya bisa ditutup sekali; percobaan kedua ditolak 409.
 */
export async function closeDay(now: Date = new Date(), ctx?: AuditContext): Promise<DailyReport> {
  const report = await buildDailyReport(now, now);
  const closed: DailyReport = { ...report, closed: true, closedAt: now };
  return getDb().transaction(async (tx) => {
    const existing = await findDayClosing(tx, report.reportDate);
    if (existing) {
      throw new ConflictError(
        `Hari operasional ${report.reportDate} sudah ditutup.`,
        "DAY_ALREADY_CLOSED",
      );
    }
    try {
      await insertDayClosing(tx, {
        businessDate: report.reportDate,
        report: snapshotJson(closed),
        closedBy: ctx?.actorId ?? null,
        closedAt: now,
      });
    } catch (error) {
      if (errorCodeOf(error) === "ER_DUP_ENTRY") {
        throw new ConflictError(
          `Hari operasional ${report.reportDate} sudah ditutup.`,
          "DAY_ALREADY_CLOSED",
        );
      }
      throw error;
    }
    await logEvent(
      tx,
      "day.closed",
      report.reportDate,
      {
        report_date: report.reportDate,
        batches: closed.batches,
        total_kg: closed.totalKg,
        dealt_kg: closed.dealtKg,
        total_value: closed.totalValue,
        outstanding_receivable: closed.outstandingReceivable,
      },
      ctx,
    );
    return closed;
  });
}

/**
 * Laporan satu tanggal operasional. Tanggal yang sudah ditutup mengembalikan
 * snapshot beku; tanggal yang belum ditutup dihitung langsung dari database.
 */
export async function getDayReport(
  options: { dateKey?: string; now?: Date } = {},
): Promise<DailyReport> {
  const now = options.now ?? new Date();
  const dateKey = options.dateKey ?? jakartaDateKey(now);
  const range = jakartaDayRangeOfKey(dateKey);
  if (!range) {
    throw new ValidationError("Tanggal harus format YYYY-MM-DD yang valid.", "VALIDATION_ERROR", [
      { field: "date", message: "Gunakan format YYYY-MM-DD, contoh 2027-01-05." },
    ]);
  }
  const db = getDb();
  const closing = await findDayClosing(db, dateKey);
  if (closing) {
    return reviveClosedReport(closing.report, closing.businessDate, closing.closedAt);
  }
  // Hari yang sudah lewat dihitung dengan waktu di ujung hari itu, supaya umur
  // piutang laporan kemarin tidak berubah hanya karena jam dinding berjalan.
  const agingNow = range.end.getTime() <= now.getTime() ? range.end : now;
  return buildDailyReport(range.start, agingNow);
}
