import { getDb } from "../../infra/db/client";
import {
  findAllocation,
  findAllocationForUpdate,
  findAllocationLines,
  insertAllocation,
  insertAllocationLines,
  markAllocationApproved,
  sumAllocatedKgByBatch,
  type NewAllocationLineRow,
} from "../../infra/db/repo/allocations";
import {
  findBatchesByIds,
  findBatchesLandedBetween,
  insertBatches,
  type NewBatchRow,
} from "../../infra/db/repo/batches";
import { logEvent } from "../../infra/db/repo/events";
import type {
  AllocationLineRecord,
  AllocationRecord,
  BatchRecord,
} from "../../infra/db/repo/mappers";
import { findPartners, lockPartnerRows } from "../../infra/db/repo/partners";
import { ConflictError, NotFoundError } from "../../shared/errors";
import { newId } from "../../shared/id";
import type { OfferRecord } from "../../infra/db/repo/mappers";
import type { BatchInput } from "../../shared/schemas";
import { buildCandidates, supplyBatchOf } from "../demand/service";
import { dispatchOffers } from "../offers/service";
import {
  assertCapacityAvailable,
  jakartaDayRange,
  usedPartnerCapacity,
} from "../partners/capacity";
import { allocate, type AllocationLineDraft } from "./allocate";

export interface AllocationPlan {
  id: string;
  status: "draft";
  items: AllocationLineDraft[];
}

export type AllocationDetail = AllocationRecord & { items: AllocationLineRecord[] };

export interface AllocationApproval {
  id: string;
  status: "approved";
  offers: OfferRecord[];
}

export async function confirmBatches(inputs: BatchInput[]): Promise<NewBatchRow[]> {
  const rows: NewBatchRow[] = inputs.map((b) => ({
    id: newId(),
    species: b.species,
    kg: b.kg,
    grade: b.grade,
    ice: b.ice,
    status: "confirmed",
    askPricePerKg: b.askPricePerKg ?? null,
    landedAt: new Date(),
  }));
  return getDb().transaction(async (tx) => {
    await insertBatches(tx, rows);
    for (const row of rows) await logEvent(tx, "batch.confirmed", row.id, row);
    return rows;
  });
}

function toLineRow(allocationId: string, line: AllocationLineDraft): NewAllocationLineRow {
  return {
    id: newId(),
    allocationId,
    batchId: line.batchId,
    partnerId: line.partnerId,
    kg: line.kg,
    pricePerKg: line.pricePerKg,
    yesterdayPrice: line.yesterdayPrice,
    tengkulakPrice: line.tengkulakPrice,
    reason: line.reason,
  };
}

export async function planAllocation(batchIds: string[]): Promise<AllocationPlan> {
  return getDb().transaction(async (tx) => {
    // Mutex kapasitas dulu: draft, offer aktif, dan deal hari ini ikut dihitung,
    // bukan cuma baris di rencana ini.
    await lockPartnerRows(tx);
    const batchRows = await findBatchesByIds(tx, batchIds);
    if (batchRows.length !== batchIds.length) {
      throw new NotFoundError("Ada batchId yang tidak ditemukan.");
    }
    const used = await usedPartnerCapacity(tx);
    const lines: AllocationLineDraft[] = [];
    for (const batch of batchRows) {
      const supply = supplyBatchOf(batch);
      const candidates = await buildCandidates(tx, supply, { usedCapacity: used });
      const batchLines = allocate(supply, candidates);
      // Batch berikutnya dalam rencana yang sama ikut melihat kg yang baru dipakai.
      for (const line of batchLines) {
        used.set(line.partnerId, (used.get(line.partnerId) ?? 0) + line.kg);
      }
      lines.push(...batchLines);
    }
    const allocationId = newId();
    await insertAllocation(tx, { id: allocationId, status: "draft" });
    await insertAllocationLines(
      tx,
      lines.map((line) => toLineRow(allocationId, line)),
    );
    await logEvent(tx, "allocation.planned", allocationId, { lines });
    return { id: allocationId, status: "draft" as const, items: lines };
  });
}

export interface SupplyItem {
  batch: BatchRecord;
  allocatedKg: number;
  remainingKg: number;
}

/** Supply hari ini (Asia/Jakarta) beserta kg yang sudah masuk rencana dan sisanya. */
export async function listSupply(now = new Date()): Promise<SupplyItem[]> {
  const db = getDb();
  const { start, end } = jakartaDayRange(now);
  const batchRows = await findBatchesLandedBetween(db, start, end);
  const allocated = await sumAllocatedKgByBatch(
    db,
    batchRows.map((b) => b.id),
  );
  return batchRows.map((batch) => {
    const allocatedKg = allocated.get(batch.id) ?? 0;
    return { batch, allocatedKg, remainingKg: Math.max(0, batch.kg - allocatedKg) };
  });
}

export async function getAllocation(id: string): Promise<AllocationDetail | null> {
  const db = getDb();
  const alloc = await findAllocation(db, id);
  if (!alloc) return null;
  const lines = await findAllocationLines(db, id);
  return { ...alloc, items: lines };
}

/** Approve rencana lalu terbitkan penawaran, satu transaksi: tidak ada alokasi approved tanpa offer. */
export async function approveAllocation(id: string): Promise<AllocationApproval> {
  return getDb().transaction(async (tx) => {
    const alloc = await findAllocationForUpdate(tx, id);
    if (!alloc) throw new NotFoundError("Alokasi tidak ditemukan.");
    if (alloc.status !== "draft") {
      throw new ConflictError(`Alokasi berstatus ${alloc.status}, tidak bisa approve.`);
    }
    // Cek ulang di titik komitmen: kapasitas bisa berubah sejak draft disusun.
    await lockPartnerRows(tx);
    const partnerList = await findPartners(tx);
    const lines = await findAllocationLines(tx, id);
    const used = await usedPartnerCapacity(tx, { excludeAllocationId: id });
    assertCapacityAvailable(partnerList, used, lines);
    await markAllocationApproved(tx, id, new Date());
    await logEvent(tx, "allocation.approved", id, {});
    const offers = await dispatchOffers(tx, id);
    return { id, status: "approved" as const, offers };
  });
}
