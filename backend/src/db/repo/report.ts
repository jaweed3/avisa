import { and, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { allocationLines, allocations, batches, deals, offers } from "../schema";
import type { Executor } from "../types";

/** Rentang satu hari operasional (instant UTC) yang dipakai semua agregat laporan. */
export interface ReportRange {
  start: Date;
  end: Date;
}

export interface ReportSnapshot {
  batches: number;
  totalKg: number;
  dealtKg: number;
  totalValue: number;
  outstandingReceivable: number;
  deals: number;
  expiredOffers: number;
  rejectedOffers: number;
  allocationSpeedMinutes: number;
  avgDiffVsYesterday: number;
  avgDiffVsTengkulak: number;
  unapprovedOffersSent: number;
}

/**
 * Agregat satu hari operasional dihitung database, termasuk metrik evaluasi
 * dampak Proposal §F. Semua metrik dibatasi rentang `range` supaya laporan
 * benar-benar laporan hari itu, bukan akumulasi seluruh tabel.
 */
export async function reportSnapshot(exec: Executor, range: ReportRange): Promise<ReportSnapshot> {
  const batchInRange = and(gte(batches.landedAt, range.start), lt(batches.landedAt, range.end));
  const dealInRange = and(gte(deals.createdAt, range.start), lt(deals.createdAt, range.end));
  const offerInRange = and(gte(offers.createdAt, range.start), lt(offers.createdAt, range.end));
  const allocInRange = and(
    gte(allocations.createdAt, range.start),
    lt(allocations.createdAt, range.end),
  );

  const [[batchAgg], [dealAgg], [offerAgg], [speedAgg], [diffAgg], [complianceAgg]] =
    await Promise.all([
      exec
        .select({
          count: sql<number>`count(*)`,
          kg: sql<number>`coalesce(sum(${batches.kg}), 0)`,
        })
        .from(batches)
        .where(batchInRange),
      exec
        .select({
          count: sql<number>`count(*)`,
          kg: sql<number>`coalesce(sum(coalesce(${deals.actualKg}, ${deals.kg})), 0)`,
          value: sql<number>`coalesce(sum(${deals.receivable}), 0)`,
          outstanding: sql<number>`coalesce(sum(${deals.receivable} - ${deals.paidAmount}), 0)`,
        })
        .from(deals)
        .where(dealInRange),
      exec
        .select({
          expired: sql<number>`coalesce(sum(case when ${offers.status} = 'expired' then 1 else 0 end), 0)`,
          rejected: sql<number>`coalesce(sum(case when ${offers.status} = 'rejected' then 1 else 0 end), 0)`,
        })
        .from(offers)
        .where(offerInRange),
      exec
        .select({
          avgSeconds: sql<number>`coalesce(avg(timestampdiff(SECOND, ${batches.landedAt}, ${deals.createdAt})), 0)`,
        })
        .from(deals)
        .innerJoin(batches, eq(deals.batchId, batches.id))
        .where(dealInRange),
      exec
        .select({
          diffYesterday: sql<number>`coalesce(avg(${allocationLines.pricePerKg} - ${allocationLines.yesterdayPrice}), 0)`,
          diffTengkulak: sql<number>`coalesce(avg(${allocationLines.pricePerKg} - ${allocationLines.tengkulakPrice}), 0)`,
        })
        .from(allocationLines)
        .innerJoin(allocations, eq(allocationLines.allocationId, allocations.id))
        .where(allocInRange),
      exec
        .select({
          unapproved: sql<number>`count(*)`,
        })
        .from(offers)
        .innerJoin(allocations, eq(offers.allocationId, allocations.id))
        // Approval dibuktikan approved_at, bukan status sekarang: alokasi sah
        // berubah approved -> done sesudah deal, dan itu bukan pelanggaran.
        .where(and(offerInRange, isNull(allocations.approvedAt))),
    ]);

  return {
    batches: Number(batchAgg?.count ?? 0),
    totalKg: Number(batchAgg?.kg ?? 0),
    dealtKg: Number(dealAgg?.kg ?? 0),
    totalValue: Number(dealAgg?.value ?? 0),
    outstandingReceivable: Number(dealAgg?.outstanding ?? 0),
    deals: Number(dealAgg?.count ?? 0),
    expiredOffers: Number(offerAgg?.expired ?? 0),
    rejectedOffers: Number(offerAgg?.rejected ?? 0),
    allocationSpeedMinutes: Math.max(
      0,
      Math.round((Number(speedAgg?.avgSeconds ?? 0) / 60) * 10) / 10,
    ),
    avgDiffVsYesterday: Math.round(Number(diffAgg?.diffYesterday ?? 0)),
    avgDiffVsTengkulak: Math.round(Number(diffAgg?.diffTengkulak ?? 0)),
    unapprovedOffersSent: Number(complianceAgg?.unapproved ?? 0),
  };
}
