import { getDb } from "../../db/client";
import {
  findDealForUpdate,
  findDeals,
  findLockedDealsByBatch,
  insertDeal,
  markDealCancelled,
  markDealSettled,
  updateDealPaidAmount,
  type NewDealRow,
} from "../../db/repo/deals";
import type { DealRecord, OfferRecord } from "../../db/repo/mappers";
import { syncAllocationCompletion } from "../../db/repo/allocations";
import { findOffer } from "../../db/repo/offers";
import { findBatch, lockBatchRow } from "../../db/repo/batches";
import { logEvent } from "../../db/repo/events";
import type { Executor } from "../../db/types";
import { enqueueNotification } from "../notifications/service";
import { ConflictError, NotFoundError, ValidationError } from "../../shared/errors";
import type { AuditContext } from "../../shared/agent";
import { newId } from "../../shared/id";

/** Toleransi pembulatan kilo floating point sebelum stok dianggap kurang. */
const STOCK_EPSILON = 1e-9;
const DEFAULT_PICKUP_LOCATION = "Dermaga TPI · Loket Penimbangan 1";
const TICKET_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateTicketCode(): string {
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += TICKET_CHARS[Math.floor(Math.random() * TICKET_CHARS.length)] ?? "X";
  }
  return `AVS-${code}`;
}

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
  const row: NewDealRow = {
    id: newId(),
    offerId: offer.id,
    batchId: offer.batchId,
    partnerId: offer.partnerId,
    kg,
    pricePerKg,
    receivable: Math.round(kg * pricePerKg),
    paidAmount: 0,
    ticketCode: generateTicketCode(),
    pickupLocation: DEFAULT_PICKUP_LOCATION,
    pickupDeadlineAt: new Date(Date.now() + 120 * 60_000),
    status: "locked",
  };
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await insertDeal(exec, row);
    } catch (err) {
      const code =
        (err as { code?: string; cause?: { code?: string } }).code ??
        (err as { cause?: { code?: string } }).cause?.code;
      if (code === "ER_DUP_ENTRY" && attempt < 4) {
        row.ticketCode = generateTicketCode();
        continue;
      }
      throw err;
    }
  }
  return row;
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
    const linkedOffer = await findOffer(tx, deal.offerId);
    if (linkedOffer && (await syncAllocationCompletion(tx, linkedOffer.allocationId))) {
      await logEvent(tx, "allocation.completed", linkedOffer.allocationId, { auto: true }, ctx);
    }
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
    const receivable = actualKg === 0 ? 0 : Math.round(actualKg * deal.pricePerKg);
    const effectivePaid = Math.round(paidAmount);
    if (effectivePaid > receivable) {
      throw new ValidationError(
        `Nominal dibayar (${effectivePaid}) melebihi tagihan akhir (${receivable}).`,
        "VALIDATION_ERROR",
      );
    }
    await markDealSettled(tx, dealId, { actualKg, receivable, paidAmount: effectivePaid });
    await logEvent(
      tx,
      "deal.settled",
      dealId,
      { actualKg, receivable, paidAmount: effectivePaid },
      ctx,
    );
    const linkedOffer = await findOffer(tx, deal.offerId);
    if (linkedOffer && (await syncAllocationCompletion(tx, linkedOffer.allocationId))) {
      await logEvent(tx, "allocation.completed", linkedOffer.allocationId, { auto: true }, ctx);
    }
    return {
      ...deal,
      actualKg,
      receivable,
      paidAmount: effectivePaid,
      status: "settled" as const,
      outstanding: receivable - effectivePaid,
    };
  });
}

/** Catat pelunasan lanjutan pada deal settled yang masih bersisa piutang. */
export async function payDealOutstanding(
  dealId: string,
  amount: number,
  ctx?: AuditContext,
): Promise<SettledDeal> {
  return getDb().transaction(async (tx) => {
    const deal = await findDealForUpdate(tx, dealId);
    if (!deal) throw new NotFoundError("Deal tidak ditemukan.", "DEAL_NOT_FOUND");
    if (deal.status !== "settled") {
      throw new ConflictError(
        `Pelunasan lanjutan hanya untuk transaksi settled (saat ini: ${deal.status}).`,
        "INVALID_STATE_TRANSITION",
      );
    }
    const outstanding = Math.max(0, deal.receivable - deal.paidAmount);
    if (outstanding <= 0) {
      throw new ConflictError("Transaksi ini sudah lunas.", "INVALID_STATE_TRANSITION");
    }
    const rounded = Math.round(amount);
    if (rounded <= 0 || rounded > outstanding) {
      throw new ValidationError(
        `Nominal pelunasan harus di antara 1 hingga ${outstanding}.`,
        "VALIDATION_ERROR",
      );
    }
    const paidAmount = deal.paidAmount + rounded;
    await updateDealPaidAmount(tx, dealId, paidAmount);
    await logEvent(tx, "deal.payment_recorded", dealId, { amount: rounded, paidAmount }, ctx);
    return {
      ...deal,
      actualKg: deal.actualKg ?? deal.kg,
      paidAmount,
      status: "settled" as const,
      outstanding: Math.max(0, deal.receivable - paidAmount),
    };
  });
}
