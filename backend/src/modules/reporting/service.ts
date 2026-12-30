import { getDb } from "../../db/client";
import { reportSnapshot } from "../../db/repo/report";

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
  allocationSpeedMinutes: number;
  absorptionRatePct: number;
  avgDiffVsYesterday: number;
  avgDiffVsTengkulak: number;
  unapprovedOffersSent: number;
}

export async function dailyReport(): Promise<DailyReport> {
  const snapshot = await reportSnapshot(getDb());
  const absorptionRatePct =
    snapshot.totalKg > 0 ? Math.round((snapshot.dealtKg / snapshot.totalKg) * 1000) / 10 : 0;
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
    allocationSpeedMinutes: snapshot.allocationSpeedMinutes,
    absorptionRatePct,
    avgDiffVsYesterday: snapshot.avgDiffVsYesterday,
    avgDiffVsTengkulak: snapshot.avgDiffVsTengkulak,
    unapprovedOffersSent: snapshot.unapprovedOffersSent,
  };
}
