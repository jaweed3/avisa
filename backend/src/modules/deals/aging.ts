import type { DealStatus } from "../../shared/status";

const DAY_SECONDS = 24 * 60 * 60;

/** Kolom deal yang dibutuhkan untuk menghitung piutang dan tunggakan. */
export interface DealAgingInput {
  partnerId: string;
  status: DealStatus;
  receivable: number;
  paidAmount: number;
  createdAt: Date;
}

/** Status pembayaran turunan: lunas, belum jatuh tempo, menunggak, atau batal. */
export type DealPaymentStatus = "paid" | "outstanding" | "overdue" | "cancelled";

/** Sisa piutang satu deal. Deal batal tidak menanggung piutang. */
export function outstandingOf(deal: DealAgingInput): number {
  if (deal.status === "cancelled") return 0;
  return Math.max(0, deal.receivable - deal.paidAmount);
}

/**
 * Umur tunggakan dalam hari: 0 selama umur piutang belum melewati `overdueDays`.
 * Sisa hari dibulatkan ke atas, jadi lewat 1 jam dari batas sudah dihitung 1 hari.
 *
 * Umur dihitung dalam detik penuh supaya pembulatan kolom DATETIME MySQL (yang
 * menyimpan res tanpa pecahan) tidak menggeser hitungan ke hari berikutnya.
 */
export function overdueDaysOf(deal: DealAgingInput, now: Date, overdueDays: number): number {
  if (outstandingOf(deal) <= 0) return 0;
  const ageSeconds = Math.floor((now.getTime() - deal.createdAt.getTime()) / 1000);
  const thresholdSeconds = Math.max(0, overdueDays) * DAY_SECONDS;
  if (ageSeconds <= thresholdSeconds) return 0;
  return Math.ceil((ageSeconds - thresholdSeconds) / DAY_SECONDS);
}

/** Status pembayaran satu deal menurut umur piutangnya. */
export function paymentStatusOf(
  deal: DealAgingInput,
  now: Date,
  overdueDays: number,
): DealPaymentStatus {
  if (deal.status === "cancelled") return "cancelled";
  if (outstandingOf(deal) <= 0) return "paid";
  return overdueDaysOf(deal, now, overdueDays) > 0 ? "overdue" : "outstanding";
}

/** Ringkasan piutang satu mitra: siapa sudah bayar dan siapa menunggak. */
export interface ReceivableRow {
  partnerId: string;
  partnerName: string;
  /** Jumlah deal yang masih menanggung piutang. */
  openDeals: number;
  /** Total piutang tercatat dari deal yang masih berjalan. */
  receivable: number;
  paid: number;
  outstanding: number;
  /** Porsi piutang yang sudah lewat batas waktu. */
  overdueAmount: number;
  overdueDeals: number;
  overdueDays: number;
  status: DealPaymentStatus;
}

/**
 * Susun piutang per mitra dari semua deal: total piutang, yang sudah dibayar,
 * sisa, dan porsi yang menunggak. Mitra dengan piutang terbesar tampil dulu.
 */
export function receivablesByPartner(
  deals: DealAgingInput[],
  partnerNames: Map<string, string>,
  now: Date,
  overdueDays: number,
): ReceivableRow[] {
  const rows = new Map<string, ReceivableRow>();
  for (const deal of deals) {
    if (deal.status === "cancelled") continue;
    const outstanding = outstandingOf(deal);
    const row = rows.get(deal.partnerId) ?? {
      partnerId: deal.partnerId,
      partnerName: partnerNames.get(deal.partnerId) ?? deal.partnerId,
      openDeals: 0,
      receivable: 0,
      paid: 0,
      outstanding: 0,
      overdueAmount: 0,
      overdueDeals: 0,
      overdueDays: 0,
      status: "paid" as DealPaymentStatus,
    };
    row.receivable += deal.receivable;
    row.paid += Math.min(deal.paidAmount, deal.receivable);
    row.outstanding += outstanding;
    if (outstanding > 0) {
      row.openDeals += 1;
      const days = overdueDaysOf(deal, now, overdueDays);
      if (days > 0) {
        row.overdueAmount += outstanding;
        row.overdueDeals += 1;
        row.overdueDays = Math.max(row.overdueDays, days);
      }
    }
    rows.set(deal.partnerId, row);
  }
  const list = [...rows.values()].map((row) => ({
    ...row,
    status:
      row.outstanding <= 0
        ? ("paid" as const)
        : row.overdueAmount > 0
          ? ("overdue" as const)
          : ("outstanding" as const),
  }));
  return list.sort(
    (a, b) => b.outstanding - a.outstanding || a.partnerName.localeCompare(b.partnerName),
  );
}
