import { getDb } from "../../db/client";
import { findAllBatches } from "../../db/repo/batches";
import { countEventsSince } from "../../db/repo/events";
import { findDeals } from "../../db/repo/deals";
import type { OfferRecord } from "../../db/repo/mappers";
import { findOffers } from "../../db/repo/offers";
import { reportSnapshot } from "../../db/repo/report";
import type { Executor } from "../../db/types";
import type { Grade } from "../../shared/schemas";
import { jakartaDayRange } from "../partners/capacity";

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
  autoApprovedAllocations: number;
  failedBatches: FailedBatch[];
}

/** Batch yang belum teralokasi penuh, dengan alasan yang bisa dibaca pelelang. */
export async function listFailedBatches(db: Executor): Promise<FailedBatch[]> {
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
    const reason = hasActive
      ? "masih menunggu jawaban mitra"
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
    autoApprovedAllocations: await countEventsSince(
      getDb(),
      "allocation.auto_approved",
      jakartaDayRange().start,
    ),
    failedBatches: await listFailedBatches(getDb()),
  };
}
