import type { BatchRecord, DealRecord } from "../../db/repo/mappers";
import type { DealPaymentStatus } from "../../modules/deals/aging";
import type { CancelledDeal, PaidDeal, SettledDeal } from "../../modules/deals/service";
import { iso } from "./iso";

/** Turunan piutang yang dihitung service; kalau tidak ada, diturunkan dari baris deal. */
interface DealDerived {
  outstanding?: number;
  paymentStatus?: DealPaymentStatus;
  overdueDays?: number;
}

export function serializeDeal(
  deal: (DealRecord | Omit<DealRecord, "createdAt" | "actualKg">) & DealDerived,
  batch?: BatchRecord | null,
) {
  const photos = batch && Array.isArray(batch.photos) ? batch.photos : [];
  const outstanding = deal.outstanding ?? Math.max(0, deal.receivable - deal.paidAmount);
  const paymentStatus: DealPaymentStatus =
    deal.paymentStatus ??
    (deal.status === "cancelled" ? "cancelled" : outstanding <= 0 ? "paid" : "outstanding");
  return {
    id: deal.id,
    offer_id: deal.offerId,
    batch_id: deal.batchId,
    partner_id: deal.partnerId,
    kg: deal.kg,
    actual_kg: "actualKg" in deal ? deal.actualKg : null,
    price_per_kg: deal.pricePerKg,
    receivable: deal.receivable,
    paid_amount: deal.paidAmount,
    ticket_code: deal.ticketCode ?? null,
    pickup_location: deal.pickupLocation ?? null,
    pickup_deadline_at: iso(deal.pickupDeadlineAt),
    outstanding,
    payment_status: paymentStatus,
    overdue_days: deal.overdueDays ?? 0,
    status: deal.status,
    created_at: "createdAt" in deal ? iso(deal.createdAt) : new Date().toISOString(),
    ...(batch
      ? {
          species: batch.species,
          grade: batch.grade,
          photo_url: photos[0] ?? null,
        }
      : {}),
  };
}

export function serializeSettledDeal(deal: SettledDeal | PaidDeal) {
  return {
    ...serializeDeal(deal),
    outstanding: deal.outstanding,
  };
}

export function serializeCancelledDeal(deal: CancelledDeal) {
  return {
    ...serializeDeal(deal),
    outstanding: deal.outstanding,
  };
}
