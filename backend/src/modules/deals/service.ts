import { getDb } from "../../db/client";
import {
  findDealForUpdate,
  findDeals,
  findLockedDealsByBatch,
  insertDeal,
  markDealSettled,
  type NewDealRow,
} from "../../db/repo/deals";
import type { DealRecord, OfferRecord } from "../../db/repo/mappers";
import { findBatch, lockBatchRow } from "../../db/repo/batches";
import { logEvent } from "../../db/repo/events";
import type { Executor } from "../../db/types";
import { ConflictError, NotFoundError } from "../../shared/errors";
import { newId } from "../../shared/id";

/** Toleransi pembulatan kilo floating point sebelum stok dianggap kurang. */
const STOCK_EPSILON = 1e-9;

export type SettledDeal = Omit<DealRecord, "actualKg" | "status"> & {
  actualKg: number;
  receivable: number;
  paidAmount: number;
  status: "settled";
  outstanding: number;
};

export interface ReserveStockInput {
  offer: OfferRecord;
  kg: number;
  pricePerKg: number;
}

/**
 * Reservasi stok di dalam transaksi pemanggil: kunci baris batch, hitung deal
 * terkunci, tolak kalau melebihi stok. Keputusan database, bukan LLM.
 */
export async function reserveStock(exec: Executor, input: ReserveStockInput): Promise<NewDealRow> {
  const { offer, kg, pricePerKg } = input;
  await lockBatchRow(exec, offer.batchId);
  const batch = await findBatch(exec, offer.batchId);
  if (!batch) throw new NotFoundError("Batch tidak ditemukan.", "BATCH_NOT_FOUND");
  const locked = await findLockedDealsByBatch(exec, offer.batchId);
  const reserved = locked.reduce((sum, d) => sum + d.kg, 0);
  if (reserved + kg > batch.kg + STOCK_EPSILON) {
    throw new ConflictError(
      `Stok tidak cukup: batch ${batch.kg} kg, sudah terkunci ${reserved} kg, diminta ${kg} kg.`,
      "INSUFFICIENT_STOCK",
    );
  }
  return insertDeal(exec, {
    id: newId(),
    offerId: offer.id,
    batchId: offer.batchId,
    partnerId: offer.partnerId,
    kg,
    pricePerKg,
    receivable: Math.round(kg * pricePerKg),
    paidAmount: 0,
    status: "locked",
  });
}

export async function listDeals(): Promise<DealRecord[]> {
  return findDeals(getDb());
}

export async function settleDeal(
  dealId: string,
  actualKg: number,
  paidAmount: number,
): Promise<SettledDeal> {
  return getDb().transaction(async (tx) => {
    const deal = await findDealForUpdate(tx, dealId);
    if (!deal) throw new NotFoundError("Deal tidak ditemukan.", "DEAL_NOT_FOUND");
    if (deal.status !== "locked") {
      throw new ConflictError(
        `Deal berstatus ${deal.status}, tidak bisa settle.`,
        "DEAL_ALREADY_SETTLED",
      );
    }
    const receivable = Math.round(actualKg * deal.pricePerKg);
    await markDealSettled(tx, dealId, { actualKg, receivable, paidAmount });
    await logEvent(tx, "deal.settled", dealId, { actualKg, receivable, paidAmount });
    return {
      ...deal,
      actualKg,
      receivable,
      paidAmount,
      status: "settled" as const,
      outstanding: receivable - paidAmount,
    };
  });
}
