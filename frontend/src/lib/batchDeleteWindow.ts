export const BATCH_DELETE_WINDOW_MS = 60_000;

export function getDeleteWindowSecondsLeft(createdAt: string, nowMs = Date.now()): number {
  const createdMs = new Date(createdAt).getTime();
  if (!Number.isFinite(createdMs)) return 0;
  const remainingMs = createdMs + BATCH_DELETE_WINDOW_MS - nowMs;
  if (remainingMs <= 0) return 0;
  return Math.ceil(remainingMs / 1000);
}

export function canDeleteWithinWindow(
  createdAt: string,
  allocatedKg: number,
  nowMs = Date.now(),
): boolean {
  return allocatedKg === 0 && getDeleteWindowSecondsLeft(createdAt, nowMs) > 0;
}
