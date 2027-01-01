import { getDb } from "../../db/client";
import { env } from "../../config/env";
import { findAllBatches } from "../../db/repo/batches";
import { findDeals } from "../../db/repo/deals";
import { countEventsBetween } from "../../db/repo/events";
import type { OfferRecord } from "../../db/repo/mappers";
import { findOffers } from "../../db/repo/offers";
import { findPartners } from "../../db/repo/partners";
import { reportSnapshot, type ReportRange } from "../../db/repo/report";
import type { Executor } from "../../db/types";
import type { Grade } from "../../shared/schemas";
import { receivablesByPartner, type ReceivableRow } from "../deals/aging";
import { jakartaDayRange } from "../partners/capacity";
import { jakartaDateKey } from "./day";

/** Satu batch yang belum terserap penuh beserta alasan gagalnya. */
export interface FailedBatch {
  batchId: string;
  species: string;
  grade: Grade;
  kg: number;
  unallocatedKg: number;
  reason: string;
}

export interface DailyReport {
  /** Tanggal operasional Asia/Jakarta ("YYYY-MM-DD"). */
  reportDate: string;
  /** Hari ini sudah ditutup dan laporannya dibekukan. */
  closed: boolean;
  closedAt: Date | null;
  batches: number;
  totalKg: number;
  dealtKg: number;
  unallocatedKg: number;
  totalValue: number;
  /** Piutang dari deal yang dibuat di hari operasional ini. */
  outstandingReceivable: number;
  /** Seluruh piutang yang masih terbuka (stok, lintas hari). */
  totalOutstandingReceivable: number;
  deals: number;
  expiredOffers: number;
  rejectedOffers: number;
  allocationSpeedMinutes: number;
  absorptionRatePct: number;
  avgDiffVsYesterday: number;
  avgDiffVsTengkulak: number;
  unapprovedOffersSent: number;
  autoApprovedAllocations: number;
  failedBatches: FailedBatch[];
  /** Piutang per mitra: siapa sudah bayar dan siapa menunggak. */
  receivables: ReceivableRow[];
}

/** Batch yang belum teralokasi penuh, dengan alasan yang bisa dibaca pelelang. */
export async function listFailedBatches(db: Executor, range?: ReportRange): Promise<FailedBatch[]> {
  const [batchRows, offerRows, dealRows] = await Promise.all([
    findAllBatches(db),
    findOffers(db),
    findDeals(db),
  ]);
  const dealtByBatch = new Map<string, number>();
  for (const deal of dealRows) {
    if (deal.status !== "locked" && deal.status !== "settled") continue;
    const kg = deal.actualKg ?? deal.kg;
    dealtByBatch.set(deal.batchId, (dealtByBatch.get(deal.batchId) ?? 0) + kg);
  }
  const offersByBatch = new Map<string, OfferRecord[]>();
  for (const offer of offerRows) {
    const list = offersByBatch.get(offer.batchId) ?? [];
    list.push(offer);
    offersByBatch.set(offer.batchId, list);
  }
  const failed: FailedBatch[] = [];
  for (const batch of batchRows) {
    // Laporan per hari operasional: hanya batch yang masuk di rentang itu.
    if (range && (batch.landedAt < range.start || batch.landedAt >= range.end)) continue;
    const dealt = dealtByBatch.get(batch.id) ?? 0;
    const unallocatedKg = Math.max(0, batch.kg - dealt);
    if (unallocatedKg <= 1e-9) continue;
    const batchOffers = offersByBatch.get(batch.id) ?? [];
    const hasActive = batchOffers.some(
      (offer) => offer.status === "sent" || offer.status === "negotiating",
    );
    const hasFailed = batchOffers.some(
      (offer) => offer.status === "rejected" || offer.status === "expired",
    );
    const hasAccepted = batchOffers.some((offer) => offer.status === "accepted");
    const reason = hasActive
      ? "masih menunggu jawaban mitra"
      : hasAccepted || dealt > 0
        ? "sisa sesudah deal terkunci, belum dialokasikan lagi"
        : hasFailed
          ? "semua penawaran ditolak atau kedaluwarsa"
          : "belum ada penawaran terkirim";
    failed.push({
      batchId: batch.id,
      species: batch.species,
      grade: batch.grade,
      kg: batch.kg,
      unallocatedKg,
      reason,
    });
  }
  return failed;
}

/**
 * Susun laporan satu hari operasional. Aliran (batch, deal, penawaran) dibatasi
 * rentang hari itu; piutang per mitra adalah stok berjalan yang dihitung pada
 * `agingNow` supaya umur tunggakannya deterministik.
 */
export async function buildDailyReport(day: Date, agingNow: Date): Promise<DailyReport> {
  const db = getDb();
  const range = jakartaDayRange(day);
  const reportDate = jakartaDateKey(day);
  const [snapshot, failedBatches, autoApprovedAllocations, dealRows, partnerRows] =
    await Promise.all([
      reportSnapshot(db, range),
      listFailedBatches(db, range),
      countEventsBetween(db, "allocation.auto_approved", range.start, range.end),
      findDeals(db),
      findPartners(db),
    ]);
  const partnerNames = new Map(partnerRows.map((partner) => [partner.id, partner.name]));
  const receivables = receivablesByPartner(dealRows, partnerNames, agingNow, env.DEAL_OVERDUE_DAYS);
  const totalOutstandingReceivable = receivables.reduce((sum, row) => sum + row.outstanding, 0);
  const absorptionRatePct =
    snapshot.totalKg > 0 ? Math.round((snapshot.dealtKg / snapshot.totalKg) * 1000) / 10 : 0;
  return {
    reportDate,
    closed: false,
    closedAt: null,
    batches: snapshot.batches,
    totalKg: snapshot.totalKg,
    dealtKg: snapshot.dealtKg,
    unallocatedKg: Math.max(0, snapshot.totalKg - snapshot.dealtKg),
    totalValue: snapshot.totalValue,
    outstandingReceivable: snapshot.outstandingReceivable,
    totalOutstandingReceivable,
    deals: snapshot.deals,
    expiredOffers: snapshot.expiredOffers,
    rejectedOffers: snapshot.rejectedOffers,
    allocationSpeedMinutes: snapshot.allocationSpeedMinutes,
    absorptionRatePct,
    avgDiffVsYesterday: snapshot.avgDiffVsYesterday,
    avgDiffVsTengkulak: snapshot.avgDiffVsTengkulak,
    unapprovedOffersSent: snapshot.unapprovedOffersSent,
    autoApprovedAllocations,
    failedBatches,
    receivables,
  };
}

/** Laporan hari operasional berjalan (atau hari dari `now`). */
export async function dailyReport(now: Date = new Date()): Promise<DailyReport> {
  return buildDailyReport(now, now);
}

/** Snapshot JSON: `closedAt` disimpan sebagai ISO string supaya bulat-balik stabil. */
export function snapshotJson(report: DailyReport): Record<string, unknown> {
  return {
    ...report,
    closedAt: report.closedAt ? report.closedAt.toISOString() : null,
  };
}

export function reviveClosedReport(
  raw: unknown,
  businessDate: string,
  closedAt: Date,
): DailyReport {
  const stored = raw as Omit<DailyReport, "closed" | "closedAt"> & { closedAt?: string | null };
  return {
    ...stored,
    reportDate: stored.reportDate ?? businessDate,
    closed: true,
    closedAt,
  };
}
