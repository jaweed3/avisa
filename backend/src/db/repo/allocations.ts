import { and, desc, eq, gte, inArray, lt, ne, sql } from "drizzle-orm";
import type { AllocationStatus } from "../../shared/status";
import { toAllocation, type AllocationLineRecord, type AllocationRecord } from "./mappers";
import { allocationLines, allocations } from "../schema";
import type { Executor } from "../types";

export interface NewAllocationRow {
  id: string;
  status: AllocationStatus;
}

export interface NewAllocationLineRow {
  id: string;
  allocationId: string;
  batchId: string;
  partnerId: string;
  kg: number;
  pricePerKg: number;
  yesterdayPrice: number;
  tengkulakPrice: number;
  reason: string;
}

export async function insertAllocation(exec: Executor, row: NewAllocationRow): Promise<void> {
  await exec.insert(allocations).values(row);
}

export async function insertAllocationLines(
  exec: Executor,
  rows: NewAllocationLineRow[],
): Promise<void> {
  if (rows.length === 0) return;
  await exec.insert(allocationLines).values(rows);
}

export async function findAllocations(exec: Executor): Promise<AllocationRecord[]> {
  const rows = await exec.select().from(allocations).orderBy(desc(allocations.createdAt));
  return rows.map(toAllocation);
}

export async function findAllocation(exec: Executor, id: string): Promise<AllocationRecord | null> {
  const [row] = await exec.select().from(allocations).where(eq(allocations.id, id));
  return row ? toAllocation(row) : null;
}

/** Kunci baris alokasi: approve dan kirim tawaran tidak boleh balapan. */
export async function findAllocationForUpdate(
  exec: Executor,
  id: string,
): Promise<AllocationRecord | null> {
  await exec.execute(sql`SELECT id FROM allocations WHERE id = ${id} FOR UPDATE`);
  return findAllocation(exec, id);
}

export async function findAllocationLinesByAllocationIds(
  exec: Executor,
  allocationIds: string[],
): Promise<AllocationLineRecord[]> {
  if (allocationIds.length === 0) return [];
  return exec
    .select()
    .from(allocationLines)
    .where(inArray(allocationLines.allocationId, allocationIds));
}

export async function findAllocationLines(
  exec: Executor,
  allocationId: string,
): Promise<AllocationLineRecord[]> {
  return exec.select().from(allocationLines).where(eq(allocationLines.allocationId, allocationId));
}

export async function markAllocationApproved(
  exec: Executor,
  id: string,
  approvedAt: Date,
): Promise<void> {
  await exec
    .update(allocations)
    .set({ status: "approved", approvedAt })
    .where(eq(allocations.id, id));
}

export async function updateAllocationLine(
  exec: Executor,
  lineId: string,
  patch: { kg?: number; pricePerKg?: number },
): Promise<void> {
  await exec
    .update(allocationLines)
    .set({
      ...(patch.kg !== undefined ? { kg: patch.kg } : {}),
      ...(patch.pricePerKg !== undefined ? { pricePerKg: patch.pricePerKg } : {}),
    })
    .where(eq(allocationLines.id, lineId));
}

/** Baris draft alokasi yang dibuat dalam rentang hari: reservasi tentatif kapasitas. */
export async function findDraftAllocationLinesCreatedBetween(
  exec: Executor,
  start: Date,
  end: Date,
  excludeAllocationId?: string,
): Promise<AllocationLineRecord[]> {
  const conditions = [
    eq(allocations.status, "draft"),
    gte(allocations.createdAt, start),
    lt(allocations.createdAt, end),
  ];
  if (excludeAllocationId) conditions.push(ne(allocations.id, excludeAllocationId));
  const rows = await exec
    .select({ line: allocationLines })
    .from(allocationLines)
    .innerJoin(allocations, eq(allocationLines.allocationId, allocations.id))
    .where(and(...conditions));
  return rows.map((row) => row.line);
}

/** Total kg yang sudah masuk rencana alokasi per batch (draft maupun approved). */
export async function sumAllocatedKgByBatch(
  exec: Executor,
  batchIds: string[],
): Promise<Map<string, number>> {
  const totals = new Map<string, number>();
  if (batchIds.length === 0) return totals;
  const rows = await exec
    .select({
      batchId: allocationLines.batchId,
      kg: sql<number>`coalesce(sum(${allocationLines.kg}), 0)`,
    })
    .from(allocationLines)
    .where(inArray(allocationLines.batchId, batchIds))
    .groupBy(allocationLines.batchId);
  for (const row of rows) totals.set(row.batchId, Number(row.kg));
  return totals;
}
