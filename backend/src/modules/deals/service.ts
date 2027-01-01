/**
 * Modul deal (permukaan publik). Implementasi dipecah per tanggung jawab:
 * - `reserve.ts`   : reservasi stok transaksi (kunci batch, tolak overbook, tiket ambil)
 * - `queries.ts`   : daftar deal + status pembayaran turunan (lunas/menunggak)
 * - `lifecycle.ts` : batal, settle (timbang aktual), pelunasan lanjutan + kabar mitra/pelelang
 * - `holds.ts`     : pelepasan reservasi deal yang lewat batas waktu (scheduler)
 */
export { reserveStock } from "./reserve";
export type { ReserveStockInput } from "./reserve";
export { listDeals } from "./queries";
export type { DealView } from "./queries";
export { cancelDeal, payDealOutstanding, recordPartnerPayment, settleDeal } from "./lifecycle";
export type { CancelledDeal, PaidDeal, RecordPaymentResult, SettledDeal } from "./lifecycle";
export {
  decideCancelRequest,
  decideWeighCorrection,
  executePaymentPending,
  requestDealAdjustment,
} from "./adjustments";
export type { DealAdjustmentActor, DealAdjustmentInput, DealAdjustmentResult } from "./adjustments";
export { listReceivables } from "./receivables";
export type { PartnerReliability, ReceivableItem, ReceivablesResult } from "./receivables";
export { sendPaymentReminders } from "./reminders";
export type { PaymentReminderResult } from "./reminders";
export { MAX_DEAL_HOLD_RELEASE_PER_TICK, releaseExpiredDealHolds } from "./holds";
export type { DealHoldReleaseOptions, DealHoldReleaseResult } from "./holds";
