/**
 * Modul laporan harian (permukaan publik). Implementasi dipecah:
 * - `report-builder.ts` : susun laporan satu hari operasional (batch, deal, piutang)
 * - `day-closing.ts`    : tutup hari (snapshot beku) dan laporan per tanggal
 * - `day.ts`            : utilitas tanggal Asia/Jakarta
 */
export type { DailyReport, FailedBatch } from "./report-builder";
export { listFailedBatches, dailyReport } from "./report-builder";
export { closeDay, getDayReport } from "./day-closing";
