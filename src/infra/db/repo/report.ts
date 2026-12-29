import { sql } from "drizzle-orm";
import { batches, deals, offers } from "../schema";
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
}

/** Agregat dihitung database, bukan dengan menarik semua baris ke memori. */
export async function reportSnapshot(exec: Executor): Promise<ReportSnapshot> {
  const [[batchAgg], [dealAgg], [offerAgg]] = await Promise.all([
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
  };
}
