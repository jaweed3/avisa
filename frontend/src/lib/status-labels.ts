import type { AllocationDetail, DealRecord, OfferRecord, ReceivableRow } from "../types/api";

/** Label status penawaran untuk badge UI. */
export const OFFER_STATUS_LABELS: Record<OfferRecord["status"], string> = {
  sent: "Menunggu",
  negotiating: "Eskalasi Nego",
  accepted: "Diterima",
  rejected: "Ditolak",
  expired: "Kedaluwarsa",
};

/** Label status transaksi (deal). */
export const DEAL_STATUS_LABELS: Record<DealRecord["status"], string> = {
  locked: "Siap Diambil",
  settled: "Selesai",
  cancelled: "Dibatalkan",
};

/** Label status rencana alokasi. */
export const ALLOCATION_STATUS_LABELS: Record<AllocationDetail["status"], string> = {
  draft: "Draft",
  approved: "Disetujui",
  done: "Selesai",
};

/** Label + kelas badge status piutang per mitra. */
export const RECEIVABLE_STATUS_LABELS: Record<ReceivableRow["status"], string> = {
  paid: "Lunas",
  outstanding: "Belum jatuh tempo",
  overdue: "Menunggak",
  cancelled: "Dibatalkan",
};

export const RECEIVABLE_STATUS_CLASSES: Record<ReceivableRow["status"], string> = {
  paid: "bg-emerald-100 text-emerald-800",
  outstanding: "bg-amber-100 text-amber-800",
  overdue: "bg-rose-100 text-rose-800",
  cancelled: "bg-slate-100 text-slate-600",
};
