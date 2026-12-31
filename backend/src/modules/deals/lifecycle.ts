import { getDb } from "../../db/client";
import { syncAllocationCompletion } from "../../db/repo/allocations";
import {
  findDealForUpdate,
  markDealCancelled,
  markDealSettled,
  updateDealPaidAmount,
} from "../../db/repo/deals";
import { logEvent } from "../../db/repo/events";
import type { DealRecord } from "../../db/repo/mappers";
import { findOffer } from "../../db/repo/offers";
import { findPartner } from "../../db/repo/partners";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import type { AuditContext } from "../../shared/agent";
import { ConflictError, NotFoundError, ValidationError } from "../../shared/errors";
import {
  dealCancelledPelelangMessage,
  dealSettledMessage,
  dealSettledPelelangMessage,
} from "../offers/messages";
import { enqueueNotification } from "../notifications/service";

/** Kalimat pembatalan transaksi ke mitra, dipakai cancel manual dan pelepasan otomatis. */
export function dealCancelledPartnerMessage(
  deal: { kg: number; pricePerKg: number },
  reason?: string,
): string {
  return (
    `Halo, ini Avisa. Transaksi ${deal.kg} kg di Rp${deal.pricePerKg}/kg dibatalkan` +
    `${reason ? ` (${reason})` : ""}. Stok dilepas ke alokasi berikutnya.`
  );
}

export type SettledDeal = Omit<DealRecord, "actualKg" | "status"> & {
  actualKg: number;
  receivable: number;
  paidAmount: number;
  status: "settled";
  outstanding: number;
};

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
      text: dealCancelledPartnerMessage(deal, reason),
      dedupeKey: `deal-cancel:${dealId}`,
    });
    const partner = await findPartner(tx, deal.partnerId);
    await enqueueNotification(tx, {
      partnerId: PELELANG_ID,
      text: dealCancelledPelelangMessage({
        partnerName: partner?.name ?? deal.partnerId,
        kg: deal.kg,
        pricePerKg: deal.pricePerKg,
        reason,
      }),
      dedupeKey: `deal-cancel-pelelang:${dealId}`,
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
    // Kelebihan bayar bukan piutang minus: uang yang masih ditagih paling kecil nol.
    const outstanding = Math.max(0, receivable - effectivePaid);
    await enqueueNotification(tx, {
      partnerId: deal.partnerId,
      text: dealSettledMessage({
        kg: deal.kg,
        actualKg,
        receivable,
        paidAmount: effectivePaid,
        outstanding,
      }),
      dedupeKey: `deal-settled:${dealId}`,
    });
    const partner = await findPartner(tx, deal.partnerId);
    await enqueueNotification(tx, {
      partnerId: PELELANG_ID,
      text: dealSettledPelelangMessage({
        partnerName: partner?.name ?? deal.partnerId,
        kg: deal.kg,
        actualKg,
        receivable,
        paidAmount: effectivePaid,
        outstanding,
      }),
      dedupeKey: `deal-settled-pelelang:${dealId}`,
    });
    return {
      ...deal,
      actualKg,
      receivable,
      paidAmount: effectivePaid,
      status: "settled" as const,
      outstanding,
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
