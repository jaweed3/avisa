import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { criticalBatchAlerts } from "../schema";
import type { Executor } from "../types";

export type CriticalBatchAlertStatus = "pending" | "approved" | "rejected" | "expired";
export type CriticalBatchAlertRecord = Omit<typeof criticalBatchAlerts.$inferSelect, "status"> & {
  status: CriticalBatchAlertStatus;
};

function toRecord(row: typeof criticalBatchAlerts.$inferSelect): CriticalBatchAlertRecord {
  return { ...row, status: row.status as CriticalBatchAlertStatus };
}

export async function insertCriticalBatchAlert(
  exec: Executor,
  row: typeof criticalBatchAlerts.$inferInsert,
): Promise<void> {
  await exec.insert(criticalBatchAlerts).values(row);
}

export async function findCriticalBatchAlert(
  exec: Executor,
  id: string,
): Promise<CriticalBatchAlertRecord | null> {
  const [row] = await exec.select().from(criticalBatchAlerts).where(eq(criticalBatchAlerts.id, id));
  return row ? toRecord(row) : null;
}

export async function findCriticalBatchAlertForUpdate(
  exec: Executor,
  id: string,
): Promise<CriticalBatchAlertRecord | null> {
  await exec.execute(sql`SELECT id FROM critical_batch_alerts WHERE id = ${id} FOR UPDATE`);
  return findCriticalBatchAlert(exec, id);
}

export async function findCriticalBatchAlertsForBatch(
  exec: Executor,
  batchId: string,
): Promise<CriticalBatchAlertRecord[]> {
  const rows = await exec
    .select()
    .from(criticalBatchAlerts)
    .where(eq(criticalBatchAlerts.batchId, batchId))
    .orderBy(desc(criticalBatchAlerts.createdAt));
  return rows.map(toRecord);
}

export async function countCriticalBatchAlertsBetween(
  exec: Executor,
  start: Date,
  end: Date,
): Promise<number> {
  const [row] = await exec
    .select({ total: sql<number>`count(*)` })
    .from(criticalBatchAlerts)
    .where(and(gte(criticalBatchAlerts.createdAt, start), lt(criticalBatchAlerts.createdAt, end)));
  return Number(row?.total ?? 0);
}

export async function updateCriticalBatchAlert(
  exec: Executor,
  id: string,
  patch: Partial<typeof criticalBatchAlerts.$inferInsert>,
  now: Date,
): Promise<void> {
  await exec
    .update(criticalBatchAlerts)
    .set({ ...patch, updatedAt: now })
    .where(eq(criticalBatchAlerts.id, id));
}

/** Alert pending yang masa keputusannya lewat; ditutup scheduler tanpa izin baru. */
export async function findExpiredCriticalBatchAlerts(
  exec: Executor,
  now: Date,
): Promise<CriticalBatchAlertRecord[]> {
  const rows = await exec
    .select()
    .from(criticalBatchAlerts)
    .where(and(eq(criticalBatchAlerts.status, "pending"), lt(criticalBatchAlerts.expiresAt, now)));
  return rows.map(toRecord);
}
