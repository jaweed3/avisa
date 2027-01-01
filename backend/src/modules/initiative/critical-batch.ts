/** Facade batch kritis: pilihan, scan inisiatif, dan keputusan LPI terpisah. */
export {
  CRITICAL_BATCH_COOLDOWN_MINUTES,
  CRITICAL_BATCH_DAILY_MAX,
  CRITICAL_BATCH_THRESHOLD_MINUTES,
} from "./critical-options";
export type {
  CriticalBatchAlertResult,
  CriticalBatchScanOptions,
  CriticalBatchScanResult,
  RescueOption,
} from "./critical-options";
export { expireCriticalBatchAlerts, scanCriticalBatches } from "./critical-scan";
export { decideCriticalBatchAlert } from "./critical-decide";
export type { DecideCriticalBatchResult } from "./critical-decide";
