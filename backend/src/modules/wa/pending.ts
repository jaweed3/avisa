/**
 * Permintaan konfirmasi manusia via chat (permukaan publik modul).
 * Implementasi dipecah per tanggung jawab:
 * - `pending-kinds.ts`   : daftar jenis aksi + skema payload per jenis
 * - `pending-summary.ts` : ringkasan bahasa manusia untuk pesan konfirmasi
 * - `pending-store.ts`   : persistensi `wa_pending_actions` (list/klaim/tutup)
 * - `pending-execute.ts` : eksekusi aksi manusia di domain
 * - `pending-reply.ts`   : penafsiran balasan pendek YA/BATAL pengguna
 */
export {
  PENDING_KINDS,
  pendingActionInputSchema,
  pendingPayloadSchemas,
  validatePendingPayload,
} from "./pending-kinds";
export type { PendingKind } from "./pending-kinds";
export {
  canonicalPayload,
  claimPendingAction,
  createPendingAction,
  finishPending,
  listPendingActions,
  PENDING_TTL_MINUTES,
} from "./pending-store";
export type { PendingActionRecord, PendingFinalStatus, PendingStatus } from "./pending-store";
export { executePendingAction } from "./pending-execute";
export type { PendingExecutionResult } from "./pending-execute";
export { handlePendingReply } from "./pending-reply";
export type { PendingReplyOutcome } from "./pending-reply";
