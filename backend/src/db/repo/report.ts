import { eq, ne, sql } from "drizzle-orm";
import { allocationLines, allocations, batches, deals, offers } from "../schema";
import type { Executor } from "../types";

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

/** Agregat dihitung database, termasuk metrik evaluasi dampak Proposal §F. */
export async function reportSnapshot(exec: Executor): Promise<ReportSnapshot> {
  const [[batchAgg], [dealAgg], [offerAgg], [speedAgg], [diffAgg], [complianceAgg]] =
    await Promise.all([
      exec
        .select({
          count: sql<number>`count(*)`,
          kg: sql<number>`coalesce(sum(${batches.kg}), 0)`,
        })
        .from(batches),
      exec
        .select({
          count: sql<number>`count(*)`,
          kg: sql<number>`coalesce(sum(coalesce(${deals.actualKg}, ${deals.kg})), 0)`,
          value: sql<number>`coalesce(sum(${deals.receivable}), 0)`,
          outstanding: sql<number>`coalesce(sum(${deals.receivable} - ${deals.paidAmount}), 0)`,
        })
        .from(deals),
      exec
        .select({
          expired: sql<number>`coalesce(sum(case when ${offers.status} = 'expired' then 1 else 0 end), 0)`,
          rejected: sql<number>`coalesce(sum(case when ${offers.status} = 'rejected' then 1 else 0 end), 0)`,
        })
        .from(offers),
      exec
        .select({
          avgSeconds: sql<number>`coalesce(avg(timestampdiff(SECOND, ${batches.landedAt}, ${deals.createdAt})), 0)`,
        })
        .from(deals)
        .innerJoin(batches, eq(deals.batchId, batches.id)),
      exec
        .select({
          diffYesterday: sql<number>`coalesce(avg(${allocationLines.pricePerKg} - ${allocationLines.yesterdayPrice}), 0)`,
          diffTengkulak: sql<number>`coalesce(avg(${allocationLines.pricePerKg} - ${allocationLines.tengkulakPrice}), 0)`,
        })
        .from(allocationLines),
      exec
        .select({
          unapproved: sql<number>`count(*)`,
        })
        .from(offers)
        .innerJoin(allocations, eq(offers.allocationId, allocations.id))
        .where(ne(allocations.status, "approved")),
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
