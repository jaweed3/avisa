import { and, desc, eq, gte, inArray, lt, ne, sql } from "drizzle-orm";
import type { AllocationStatus } from "../../shared/status";
import { toAllocation, type AllocationLineRecord, type AllocationRecord } from "./mappers";
import {
  allocationLines,
  allocations,
  deals,
  offers,
  partnerRequestLines,
  partnerRequests,
} from "../schema";
import type { Executor } from "../types";

export interface NewAllocationRow {
  id: string;
  status: AllocationStatus;
  approvedAt?: Date | null;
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

export async function markAllocationDone(exec: Executor, id: string): Promise<void> {
  await exec.update(allocations).set({ status: "done" }).where(eq(allocations.id, id));
}

/**
 * Periksa apakah seluruh penawaran dan transaksi milik satu alokasi sudah tuntas
 * (tidak ada offer sent/negotiating dan tidak ada deal locked). Jika ya, naikkan status ke done.
 */
export async function syncAllocationCompletion(
  exec: Executor,
  allocationId: string,
): Promise<boolean> {
  const alloc = await findAllocation(exec, allocationId);
  if (!alloc || alloc.status !== "approved") return false;
  const offerRows = await exec
    .select({ id: offers.id, status: offers.status })
    .from(offers)
    .where(eq(offers.allocationId, allocationId));
  if (offerRows.length === 0) return false;
  if (offerRows.some((o) => o.status === "sent" || o.status === "negotiating")) return false;
  const offerIds = offerRows.map((o) => o.id);
  const dealRows = await exec
    .select({ status: deals.status })
    .from(deals)
    .where(inArray(deals.offerId, offerIds));
  if (dealRows.some((d) => d.status === "locked")) return false;
  await markAllocationDone(exec, allocationId);
  return true;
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

export async function deleteAllocationDraft(exec: Executor, id: string): Promise<void> {
  await exec.delete(allocationLines).where(eq(allocationLines.allocationId, id));
  await exec.delete(allocations).where(eq(allocations.id, id));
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

/** Draft alokasi yang dibuat sebelum `before`: bahan aturan cadangan saat pelelang diam. */
export async function findDraftAllocationsCreatedBefore(
  exec: Executor,
  before: Date,
): Promise<AllocationRecord[]> {
  const rows = await exec
    .select()
    .from(allocations)
    .where(and(eq(allocations.status, "draft"), lt(allocations.createdAt, before)));
  return rows.map(toAllocation);
}

/**
 * Kg batch yang sudah terikat: draft alokasi, offer aktif, dan deal terkunci/settle.
 * Offer rejected/expired dan deal cancelled tidak dihitung, jadi kg-nya bebas lagi.
 */
export async function sumCommittedKgByBatch(
  exec: Executor,
  batchIds: string[],
): Promise<Map<string, number>> {
  const totals = new Map<string, number>();
  if (batchIds.length === 0) return totals;
  const add = (batchId: string, kg: number) =>
    totals.set(batchId, (totals.get(batchId) ?? 0) + Number(kg));
  const [draftRows, offerRows, dealRows, holdRows] = await Promise.all([
    exec
      .select({
        batchId: allocationLines.batchId,
        kg: sql<number>`coalesce(sum(${allocationLines.kg}), 0)`,
      })
      .from(allocationLines)
      .innerJoin(allocations, eq(allocationLines.allocationId, allocations.id))
      .where(and(eq(allocations.status, "draft"), inArray(allocationLines.batchId, batchIds)))
      .groupBy(allocationLines.batchId),
    exec
      .select({
        batchId: offers.batchId,
        kg: sql<number>`coalesce(sum(least(coalesce(${offers.negotiatedKg}, ${offers.kg}), ${offers.kg})), 0)`,
      })
      .from(offers)
      .where(
        and(inArray(offers.batchId, batchIds), inArray(offers.status, ["sent", "negotiating"])),
      )
      .groupBy(offers.batchId),
    exec
      .select({
        batchId: deals.batchId,
        kg: sql<number>`coalesce(sum(coalesce(${deals.actualKg}, ${deals.kg})), 0)`,
      })
      .from(deals)
      .where(and(inArray(deals.batchId, batchIds), inArray(deals.status, ["locked", "settled"])))
      .groupBy(deals.batchId),
    // Tahanan permintaan mitra menunggu keputusan pelelang ikut mengikat stok,
    // supaya rencana alokasi dan redistribusi tidak menjanjikan kg yang sama.
    exec
      .select({
        batchId: partnerRequestLines.batchId,
        kg: sql<number>`coalesce(sum(${partnerRequestLines.kg}), 0)`,
      })
      .from(partnerRequestLines)
      .innerJoin(partnerRequests, eq(partnerRequestLines.requestId, partnerRequests.id))
      .where(
        and(
          sql`(${partnerRequests.status} = 'hold' OR (${partnerRequests.status} = 'quoted' AND ${partnerRequests.source} = 'waitlist_partial'))`,
          inArray(partnerRequestLines.batchId, batchIds),
        ),
      )
      .groupBy(partnerRequestLines.batchId),
  ]);
  for (const row of draftRows) add(row.batchId, row.kg);
  for (const row of offerRows) add(row.batchId, row.kg);
  for (const row of dealRows) add(row.batchId, row.kg);
  for (const row of holdRows) add(row.batchId, row.kg);
  return totals;
}

/** Total kg yang sudah masuk rencana alokasi per batch (draft maupun approved). */
