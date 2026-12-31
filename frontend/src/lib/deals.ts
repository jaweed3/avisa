import type { DealPaymentStatus, DealRecord } from "../types/api";

/** Sisa piutang: pakai hitungan backend bila ada, kalau tidak turunkan dari baris deal. */
export function dealOutstanding(deal: DealRecord): number {
  return deal.outstanding ?? Math.max(0, deal.receivable - deal.paid_amount);
}

/** Umur tunggakan (hari) versi backend; 0 kalau belum lewat batas waktu. */
export function dealOverdueDays(deal: DealRecord): number {
  return deal.overdue_days ?? 0;
}

/** Status pembayaran: pakai field backend, fallback turunkan dari status deal. */
export function dealPaymentStatus(deal: DealRecord): DealPaymentStatus {
  if (deal.payment_status) return deal.payment_status;
  if (deal.status === "cancelled") return "cancelled";
  if (deal.status === "settled" && dealOutstanding(deal) <= 0) return "paid";
  return "outstanding";
}

export function dealIsOverdue(deal: DealRecord): boolean {
  return dealPaymentStatus(deal) === "overdue";
}
