import { getDb } from "../../db/client";
import { env } from "../../config/env";
import {
  findDealForUpdate,
  findDeals,
  findLockedDealsByBatch,
  findLockedDealsCreatedBefore,
  insertDeal,
  markDealCancelled,
  markDealSettled,
  updateDealPaidAmount,
  type NewDealRow,
} from "../../db/repo/deals";
import type { DealRecord, OfferRecord } from "../../db/repo/mappers";
import { findBatch, lockBatchRow } from "../../db/repo/batches";
import { logEvent } from "../../db/repo/events";
import { findPartner } from "../../db/repo/partners";
import type { Executor } from "../../db/types";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import { enqueueNotification } from "../notifications/service";
import {
  dealCancelledPelelangMessage,
  dealHoldExpiredMessage,
  dealHoldNeedsDecisionMessage,
  dealSettledMessage,
  dealSettledPelelangMessage,
} from "../offers/messages";
import { ConflictError, NotFoundError, ValidationError } from "../../shared/errors";
import type { AuditContext } from "../../shared/agent";
import { newId } from "../../shared/id";
import { overdueDaysOf, outstandingOf, paymentStatusOf, type DealPaymentStatus } from "./aging";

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

/** Batas aman pelepasan reservasi deal per putaran scheduler. */
export const MAX_DEAL_HOLD_RELEASE_PER_TICK = 5;

/** Kalimat pembatalan transaksi ke mitra, dipakai cancel manual dan pelepasan otomatis. */
function dealCancelledPartnerMessage(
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

/** Deal + status pembayaran turunan: siapa sudah bayar dan siapa menunggak. */
export type DealView = DealRecord & {
  outstanding: number;
  overdueDays: number;
  paymentStatus: DealPaymentStatus;
};

export async function listDeals(partnerId?: string, now: Date = new Date()): Promise<DealView[]> {
  const rows = await findDeals(getDb(), partnerId);
  return rows.map((deal) => ({
    ...deal,
    outstanding: outstandingOf(deal),
    overdueDays: overdueDaysOf(deal, now, env.DEAL_OVERDUE_DAYS),
    paymentStatus: paymentStatusOf(deal, now, env.DEAL_OVERDUE_DAYS),
  }));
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

export interface DealHoldReleaseOptions {
  now?: Date;
  /** Batas waktu reservasi (menit); 0 = tanpa batas waktu, tidak melepas apa pun. */
  timeoutMinutes?: number;
  maxPerTick?: number;
}

export interface DealHoldReleaseResult {
  /** Deal yang dilepas otomatis karena lewat batas waktu tanpa pembayaran. */
  released: string[];
  /** Deal yang lewat batas waktu tetapi sudah menerima pembayaran: butuh keputusan pelelang. */
  needsDecision: string[];
  skipped: Array<{ dealId: string; reason: string }>;
}

/**
 * Reservasi stok deal punya batas waktu, sama seperti penawaran punya deadline.
 * Deal terkunci yang lewat batas waktu tanpa pembayaran dilepas otomatis supaya
 * stok tidak menganggur selamanya kalau mitra diam setelah accept. Deal yang
 * sudah menerima pembayaran tidak pernah dibatalkan mesin: pelelang yang putuskan.
 */
export async function releaseExpiredDealHolds(
  options: DealHoldReleaseOptions = {},
): Promise<DealHoldReleaseResult> {
  const result: DealHoldReleaseResult = { released: [], needsDecision: [], skipped: [] };
  const timeoutMinutes = options.timeoutMinutes ?? env.DEAL_HOLD_TIMEOUT_MINUTES;
  if (timeoutMinutes <= 0) return result;

  const now = options.now ?? new Date();
  const maxPerTick = options.maxPerTick ?? MAX_DEAL_HOLD_RELEASE_PER_TICK;
  const cutoff = new Date(now.getTime() - timeoutMinutes * 60_000);
  const candidates = await findLockedDealsCreatedBefore(getDb(), cutoff);
  let processed = 0;

  for (const candidate of candidates) {
    if (processed >= maxPerTick) {
      result.skipped.push({
        dealId: candidate.id,
        reason: "batas pelepasan reservasi per putaran tercapai",
      });
      continue;
    }
    processed += 1;
    try {
      const outcome = await getDb().transaction(async (tx) => {
        // Kunci baris deal lalu baca ulang: dua scheduler tidak bisa melepas
        // deal yang sama dua kali.
        const deal = await findDealForUpdate(tx, candidate.id);
        if (!deal) return { kind: "skipped" as const, reason: "deal tidak ditemukan" };
        if (deal.status !== "locked") {
          return { kind: "skipped" as const, reason: `deal berstatus ${deal.status}` };
        }
        const partner = await findPartner(tx, deal.partnerId);
        const partnerName = partner?.name ?? deal.partnerId;
        if (deal.paidAmount > 0) {
          await logEvent(
            tx,
            "deal.hold_needs_decision",
            deal.id,
            { timeoutMinutes },
            {
              actorRole: "system",
              actorId: "scheduler",
            },
          );
          await enqueueNotification(tx, {
            partnerId: PELELANG_ID,
            text: dealHoldNeedsDecisionMessage({
              partnerName,
              kg: deal.kg,
              receivable: deal.receivable,
              paidAmount: deal.paidAmount,
              timeoutMinutes,
            }),
            dedupeKey: `deal-hold-decision:${deal.id}`,
          });
          return { kind: "needsDecision" as const };
        }
        const reason = "batas waktu reservasi deal habis";
        await markDealCancelled(tx, deal.id);
        await logEvent(
          tx,
          "deal.hold_expired",
          deal.id,
          { timeoutMinutes },
          {
            actorRole: "system",
            actorId: "scheduler",
          },
        );
        await enqueueNotification(tx, {
          partnerId: deal.partnerId,
          text: dealCancelledPartnerMessage(deal, reason),
          dedupeKey: `deal-cancel:${deal.id}`,
        });
        await enqueueNotification(tx, {
          partnerId: PELELANG_ID,
          text: dealHoldExpiredMessage({
            partnerName,
            kg: deal.kg,
            receivable: deal.receivable,
            timeoutMinutes,
          }),
          dedupeKey: `deal-hold-expired:${deal.id}`,
        });
        return { kind: "released" as const };
      });
      if (outcome.kind === "released") result.released.push(candidate.id);
      else if (outcome.kind === "needsDecision") result.needsDecision.push(candidate.id);
      else result.skipped.push({ dealId: candidate.id, reason: outcome.reason });
    } catch (error) {
      if (!(error instanceof ConflictError) && !(error instanceof ValidationError)) throw error;
      result.skipped.push({ dealId: candidate.id, reason: error.message });
    }
  }
  return result;
}
