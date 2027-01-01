import { subtotalKg } from "../../shared/money";
import { getDb } from "../../db/client";
import { sumCommittedKgByBatch, syncAllocationCompletion } from "../../db/repo/allocations";
import { findBatch } from "../../db/repo/batches";
import {
  findDealForUpdate,
  findDeals,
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
import { dealCancelledPelelangMessage } from "../offers/messages";
import {
  dealCancelApprovedPartnerMessage,
  paymentRecordedPartnerMessage,
  weighCorrectedPartnerMessage,
  weighCorrectedPelelangMessage,
} from "./messages";
import { enqueueNotification } from "../notifications/service";

/** Kalimat pembatalan transaksi ke mitra, dipakai cancel manual dan pelepasan otomatis. */
export function dealCancelledPartnerMessage(
  deal: { kg: number; pricePerKg: number },
  reason?: string,
): string {
  return (
    `Maaf Pak/Bu, transaksi ${deal.kg} kg di Rp${deal.pricePerKg}/kg dibatalkan` +
    `${reason ? ` (${reason})` : ""}. Stok dilepas ke alokasi berikutnya.`
  );
}

export type SettledDeal = Omit<DealRecord, "actualKg" | "status"> & {
  actualKg: number;
  receivable: number;
  paidAmount: number;
  status: "settled";
  outstanding: number;
  releasedKg: number;
  alreadyApplied: boolean;
};

/** Hasil pembayaran satu deal; status asal dipertahankan, locked tidak diklaim settled. */
export type PaidDeal = Omit<DealRecord, "actualKg"> & {
  actualKg: number;
  outstanding: number;
  releasedKg: number;
  alreadyApplied: boolean;
};

export type CancelledDeal = Omit<DealRecord, "status" | "receivable"> & {
  status: "cancelled";
  receivable: number;
  outstanding: number;
  refundDue: number;
  releasedKg: number;
  alreadyApplied: boolean;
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
  opts: { notifyPelelang?: boolean; notifyPartner?: boolean } = {},
): Promise<CancelledDeal> {
  return getDb().transaction(async (tx) => {
    const deal = await findDealForUpdate(tx, dealId);
    if (!deal) throw new NotFoundError("Deal tidak ditemukan.", "DEAL_NOT_FOUND");
    if (deal.status === "cancelled") {
      return {
        ...deal,
        status: "cancelled" as const,
        receivable: 0,
        outstanding: 0,
        refundDue: deal.paidAmount,
        releasedKg: 0,
        alreadyApplied: true,
      };
    }
    if (deal.status !== "locked") {
      throw new ConflictError(
        "Transaksi yang sudah selesai timbang tidak bisa dibatalkan begitu saja. " +
          "Koreksi kilo atau pembayaran perlu keputusan pelelang tersendiri.",
        "DEAL_ALREADY_SETTLED",
      );
    }
    await markDealCancelled(tx, dealId);
    await logEvent(
      tx,
      "deal.cancelled",
      dealId,
      { reason: reason ?? null, refundDue: deal.paidAmount },
      ctx,
    );
    const linkedOffer = await findOffer(tx, deal.offerId);
    if (linkedOffer && (await syncAllocationCompletion(tx, linkedOffer.allocationId))) {
      await logEvent(tx, "allocation.completed", linkedOffer.allocationId, { auto: true }, ctx);
    }
    const batch = await findBatch(tx, deal.batchId);
    if (opts.notifyPartner !== false) {
      await enqueueNotification(tx, {
        partnerId: deal.partnerId,
        text: batch
          ? dealCancelApprovedPartnerMessage({
              species: batch.species,
              grade: batch.grade,
              kg: deal.actualKg ?? deal.kg,
              refundDue: deal.paidAmount,
            })
          : dealCancelledPartnerMessage(deal, reason),
        dedupeKey: `deal-cancel:${dealId}`,
      });
    }
    const partner = await findPartner(tx, deal.partnerId);
    if (opts.notifyPelelang !== false) {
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
    }
    return {
      ...deal,
      status: "cancelled" as const,
      receivable: 0,
      outstanding: 0,
      refundDue: deal.paidAmount,
      releasedKg: deal.actualKg ?? deal.kg,
      alreadyApplied: false,
    };
  });
}

const EPSILON = 1e-9;

/**
 * Catat atau koreksi kilo timbang sebenarnya. Deal terkunci menjadi settled,
 * deal settled yang belum lunas boleh dikoreksi, deal lunas atau batal tidak
 * diubah diam-diam. Koreksi yang sama idempoten dan tidak mengabari ulang.
 */
export async function settleDeal(
  dealId: string,
  actualKg: number,
  paidAmount: number,
  ctx?: AuditContext,
  opts: { notifyPelelang?: boolean; notifyPartner?: boolean } = {},
): Promise<SettledDeal> {
  if (!Number.isFinite(actualKg) || actualKg <= 0) {
    throw new ValidationError(
      "Kilo timbang harus lebih dari nol. Kalau tidak jadi ambil, pakai jalur batal ya.",
      "VALIDATION_ERROR",
    );
  }
  return getDb().transaction(async (tx) => {
    const deal = await findDealForUpdate(tx, dealId);
    if (!deal) throw new NotFoundError("Deal tidak ditemukan.", "DEAL_NOT_FOUND");
    if (deal.status === "cancelled") {
      throw new ConflictError(
        "Transaksi sudah dibatalkan, timbangannya tidak bisa dikoreksi.",
        "DEAL_ALREADY_SETTLED",
      );
    }
    const oldKg = deal.actualKg ?? deal.kg;
    const receivable = subtotalKg(actualKg, deal.pricePerKg);
    const requestedPaid = Math.round(paidAmount);
    const effectivePaid = Math.max(deal.paidAmount, requestedPaid);
    if (deal.status === "settled" && Math.abs(oldKg - actualKg) <= EPSILON) {
      if (requestedPaid > deal.paidAmount) {
        throw new ConflictError(
          "Timbangan yang sama sudah tercatat. Pembayaran tambahan catat lewat jalur pembayaran ya.",
          "DEAL_ALREADY_SETTLED",
        );
      }
      return {
        ...deal,
        actualKg: oldKg,
        status: "settled" as const,
        outstanding: Math.max(0, deal.receivable - deal.paidAmount),
        releasedKg: 0,
        alreadyApplied: true,
      };
    }
    if (deal.status === "settled" && deal.receivable - deal.paidAmount <= 0) {
      throw new ConflictError(
        "Transaksi sudah lunas, timbangannya tidak saya koreksi diam-diam. Perlu keputusan pelelang tersendiri.",
        "DEAL_ALREADY_SETTLED",
      );
    }
    if (effectivePaid > receivable) {
      throw new ValidationError(
        `Pembayaran yang sudah masuk melebihi subtotal koreksi. Perlu keputusan pelelang soal selisihnya.`,
        "VALIDATION_ERROR",
      );
    }
    const batch = await findBatch(tx, deal.batchId);
    if (!batch) throw new NotFoundError("Batch deal tidak ditemukan.", "BATCH_NOT_FOUND");
    const committed = (await sumCommittedKgByBatch(tx, [deal.batchId])).get(deal.batchId) ?? 0;
    const availableForDeal = batch.kg - Math.max(0, committed - oldKg);
    if (actualKg > availableForDeal + EPSILON) {
      throw new ValidationError(
        `Kilo timbang melebihi stok batch yang tersedia untuk transaksi ini (${availableForDeal} kg).`,
        "VALIDATION_ERROR",
      );
    }
    await markDealSettled(tx, dealId, { actualKg, receivable, paidAmount: effectivePaid });
    await logEvent(
      tx,
      deal.status === "settled" ? "deal.weigh_corrected" : "deal.settled",
      dealId,
      { oldKg, actualKg, receivable, paidAmount: effectivePaid },
      ctx,
    );
    const linkedOffer = await findOffer(tx, deal.offerId);
    if (linkedOffer && (await syncAllocationCompletion(tx, linkedOffer.allocationId))) {
      await logEvent(tx, "allocation.completed", linkedOffer.allocationId, { auto: true }, ctx);
    }
    const outstanding = Math.max(0, receivable - effectivePaid);
    const partner = await findPartner(tx, deal.partnerId);
    if (opts.notifyPartner !== false) {
      await enqueueNotification(tx, {
        partnerId: deal.partnerId,
        text: weighCorrectedPartnerMessage({
          species: batch.species,
          grade: batch.grade,
          oldKg,
          actualKg,
          pricePerKg: deal.pricePerKg,
          receivable,
          paidAmount: effectivePaid,
          outstanding,
        }),
        dedupeKey: `deal-weigh:${dealId}:${actualKg}:${receivable}`,
      });
    }
    if (opts.notifyPelelang !== false) {
      await enqueueNotification(tx, {
        partnerId: PELELANG_ID,
        text: weighCorrectedPelelangMessage({
          partnerName: partner?.name ?? deal.partnerId,
          species: batch.species,
          grade: batch.grade,
          oldKg,
          actualKg,
          receivable,
          outstanding,
        }),
        dedupeKey: `deal-weigh-pelelang:${dealId}:${actualKg}:${receivable}`,
      });
    }
    return {
      ...deal,
      actualKg,
      receivable,
      paidAmount: effectivePaid,
      status: "settled" as const,
      outstanding,
      releasedKg: Math.max(0, oldKg - actualKg),
      alreadyApplied: false,
    };
  });
}

export interface PaymentAllocationResult {
  dealId: string;
  amount: number;
  outstanding: number;
}

export interface RecordPaymentResult {
  partnerId: string;
  amount: number;
  totalOutstanding: number;
  allocations: PaymentAllocationResult[];
}

/**
 * Catat pembayaran manusia ke deal yang disebut, atau deal tertua mitra yang
 * belum lunas. Satu pembayaran boleh menutup beberapa deal berurutan.
 */
export async function recordPartnerPayment(
  input: { partnerId: string; amount: number; dealId?: string },
  ctx?: AuditContext,
  opts: { notifyPartner?: boolean } = {},
): Promise<RecordPaymentResult> {
  const amount = Math.round(input.amount);
  if (!Number.isFinite(input.amount) || amount <= 0) {
    throw new ValidationError("Nominal pembayaran harus lebih dari nol.", "VALIDATION_ERROR");
  }
  return getDb().transaction(async (tx) => {
    const all = (await findDeals(tx, input.partnerId))
      .filter((deal) => deal.status === "locked" || deal.status === "settled")
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
    const open = all.filter((deal) => deal.receivable - deal.paidAmount > 0);
    const targets = input.dealId ? open.filter((deal) => deal.id === input.dealId) : open;
    if (input.dealId && targets.length === 0) {
      const named = all.find((deal) => deal.id === input.dealId);
      throw new ValidationError(
        named
          ? "Transaksi yang disebut sudah lunas atau tidak bisa dibayar lagi."
          : "Transaksi yang disebut bukan milik mitra itu atau tidak ditemukan.",
        "VALIDATION_ERROR",
      );
    }
    const totalOutstandingBefore = targets.reduce(
      (sum, deal) => sum + Math.max(0, deal.receivable - deal.paidAmount),
      0,
    );
    if (totalOutstandingBefore <= 0) {
      throw new ConflictError("Mitra ini tidak punya sisa utang.", "INVALID_STATE_TRANSITION");
    }
    if (amount > totalOutstandingBefore) {
      throw new ValidationError(
        `Pembayaran melebihi sisa utang yang bisa dialokasikan. Sisa utangnya ${totalOutstandingBefore}.`,
        "VALIDATION_ERROR",
      );
    }
    let remaining = amount;
    const allocations: PaymentAllocationResult[] = [];
    for (const target of targets) {
      if (remaining <= 0) break;
      const deal = await findDealForUpdate(tx, target.id);
      if (!deal || (deal.status !== "locked" && deal.status !== "settled")) continue;
      const outstanding = Math.max(0, deal.receivable - deal.paidAmount);
      if (outstanding <= 0) continue;
      const applied = Math.min(remaining, outstanding);
      const paidAmount = deal.paidAmount + applied;
      await updateDealPaidAmount(tx, deal.id, paidAmount);
      await logEvent(tx, "deal.payment_recorded", deal.id, { amount: applied, paidAmount }, ctx);
      allocations.push({ dealId: deal.id, amount: applied, outstanding: outstanding - applied });
      remaining -= applied;
    }
    if (remaining > 0) {
      throw new ConflictError(
        "Sisa utang berubah saat pembayaran dicatat, coba lagi ya.",
        "INVALID_STATE_TRANSITION",
      );
    }
    const after = await findDeals(tx, input.partnerId);
    const totalOutstanding = after
      .filter((deal) => deal.status === "locked" || deal.status === "settled")
      .reduce((sum, deal) => sum + Math.max(0, deal.receivable - deal.paidAmount), 0);
    if (opts.notifyPartner !== false) {
      await enqueueNotification(tx, {
        partnerId: input.partnerId,
        text: paymentRecordedPartnerMessage({ amount, totalOutstanding }),
        dedupeKey: `deal-payment:${input.partnerId}:${allocations.map((a) => `${a.dealId}-${a.amount}-${a.outstanding}`).join(":")}`,
      });
    }
    return { partnerId: input.partnerId, amount, totalOutstanding, allocations };
  });
}

/** Kompatibilitas route lama: pembayaran satu deal settled atau terkunci. */
export async function payDealOutstanding(
  dealId: string,
  amount: number,
  ctx?: AuditContext,
): Promise<PaidDeal> {
  const before = await getDb().transaction(async (tx) => findDealForUpdate(tx, dealId));
  if (!before) throw new NotFoundError("Deal tidak ditemukan.", "DEAL_NOT_FOUND");
  await recordPartnerPayment({ partnerId: before.partnerId, amount, dealId }, ctx);
  const deal = await getDb().transaction(async (tx) => findDealForUpdate(tx, dealId));
  if (!deal) throw new NotFoundError("Deal tidak ditemukan.", "DEAL_NOT_FOUND");
  return {
    ...deal,
    actualKg: deal.actualKg ?? deal.kg,
    outstanding: Math.max(0, deal.receivable - deal.paidAmount),
    releasedKg: 0,
    alreadyApplied: false,
  };
}
