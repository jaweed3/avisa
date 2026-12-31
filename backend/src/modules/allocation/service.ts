/**
 * Modul alokasi (permukaan publik). Implementasi dipecah per tanggung jawab:
 * - `batches.ts`  : CRUD batch + supply hari ini
 * - `planning.ts` : rencana alokasi otomatis (draft + pesan ke pelelang)
 * - `manual.ts`   : alokasi manual, hapus draft, revisi baris draft
 * - `queries.ts`  : baca daftar/detail alokasi (dengan nama mitra & batch)
 * - `approval.ts` : approval gate, selesai manual, turun grade, auto-approve, auto-downgrade
 */
export { confirmBatches, deleteBatch, listSupply, updateBatch } from "./batches";
export type { SupplyItem } from "./batches";
export { planAllocation } from "./planning";
export type { AllocationPlan } from "./planning";
export { createManualAllocation, deleteDraftAllocation, reviseAllocationLines } from "./manual";
export type { AllocationLineRevision, ManualAllocationLineInput } from "./manual";
export { getAllocation, listAllocations } from "./queries";
export type { AllocationDetail, AllocationLineDetail } from "./queries";
export {
  AUTO_APPROVE_MINUTES_DEFAULT,
  MAX_AUTO_APPROVE_PER_TICK,
  MAX_AUTO_DOWNGRADE_PER_TICK,
  approveAllocation,
  approveStaleAllocations,
  autoDowngradeStaleBatches,
  completeAllocation,
  downgradeBatch,
} from "./approval";
export type {
  AllocationApproval,
  AutoApproveResult,
  AutoDowngradeOptions,
  AutoDowngradeResult,
  DowngradeResult,
} from "./approval";
