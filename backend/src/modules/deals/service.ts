import { getDb } from "../../db/client";
import {
  findDealForUpdate,
  findDeals,
  findLockedDealsByBatch,
  insertDeal,
  markDealCancelled,
  markDealSettled,
  type NewDealRow,
} from "../../db/repo/deals";
import type { DealRecord, OfferRecord } from "../../db/repo/mappers";
import { findBatch, lockBatchRow } from "../../db/repo/batches";
import { logEvent } from "../../db/repo/events";
import type { Executor } from "../../db/types";
import { enqueueNotification } from "../notifications/service";
import { ConflictError, NotFoundError, ValidationError } from "../../shared/errors";
import type { AuditContext } from "../../shared/agent";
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

export async function listDeals(partnerId?: string): Promise<DealRecord[]> {
  return findDeals(getDb(), partnerId);
}

export type CancelledDeal = Omit<DealRecord, "status" | "receivable"> & {
  status: "cancelled";
  receivable: number;
  outstanding: number;
};

/**
 * Batalkan deal terkunci (mitra tidak jadi ambil): stok dilepas dan piutang
 * dinolkan, mitra dikabari lewat outbox. Deal yang sudah ada pembayaran atau
 * sudah settle wajib lewat settle dengan kilo timbang asli.
 */
export async function cancelDeal(
  dealId: string,
  reason?: string,
  ctx?: AuditContext,
): Promise<CancelledDeal> {
  return getDb().transaction(async (tx) => {
    const deal = await findDealForUpdate(tx, dealId);
    if (!deal) throw new NotFoundError("Deal tidak ditemukan.", "DEAL_NOT_FOUND");
    if (deal.status !== "locked") {
      throw new ConflictError(
        `Deal berstatus ${deal.status}, tidak bisa dibatalkan.`,
        "DEAL_ALREADY_SETTLED",
      );
    }
    if (deal.paidAmount > 0) {
      throw new ValidationError(
        "Deal sudah menerima pembayaran; catat lewat settle dengan kilo timbang asli.",
        "VALIDATION_ERROR",
      );
    }
    await markDealCancelled(tx, dealId);
    await logEvent(tx, "deal.cancelled", dealId, { reason: reason ?? null }, ctx);
    await enqueueNotification(tx, {
      partnerId: deal.partnerId,
      text:
        `Halo, ini Avisa. Transaksi ${deal.kg} kg di Rp${deal.pricePerKg}/kg dibatalkan` +
        `${reason ? ` (${reason})` : ""}. Stok dilepas ke alokasi berikutnya.`,
      dedupeKey: `deal-cancel:${dealId}`,
    });
    return { ...deal, status: "cancelled" as const, receivable: 0, outstanding: 0 };
  });
}

export async function settleDeal(
  dealId: string,
  actualKg: number,
  paidAmount: number,
  ctx?: AuditContext,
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
    await logEvent(tx, "deal.settled", dealId, { actualKg, receivable, paidAmount }, ctx);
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
