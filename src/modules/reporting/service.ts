import { getDb } from "../../infra/db/client";
import { reportSnapshot } from "../../infra/db/repo/report";

export interface DailyReport {
  batches: number;
  totalKg: number;
  dealtKg: number;
  unallocatedKg: number;
  totalValue: number;
  outstandingReceivable: number;
  deals: number;
  expiredOffers: number;
  rejectedOffers: number;
}

export async function dailyReport(): Promise<DailyReport> {
  const snapshot = await reportSnapshot(getDb());
  return {
    batches: snapshot.batches,
    totalKg: snapshot.totalKg,
    dealtKg: snapshot.dealtKg,
    unallocatedKg: Math.max(0, snapshot.totalKg - snapshot.dealtKg),
    totalValue: snapshot.totalValue,
    outstandingReceivable: snapshot.outstandingReceivable,
    deals: snapshot.deals,
    expiredOffers: snapshot.expiredOffers,
    rejectedOffers: snapshot.rejectedOffers,
  };
}
