import { getDb } from "../../db/client";
import {
  findAllocation,
  findAllocationForUpdate,
  findAllocationLines,
  findAllocationLinesByAllocationIds,
  findAllocations,
  insertAllocation,
  insertAllocationLines,
  markAllocationApproved,
  sumAllocatedKgByBatch,
  updateAllocationLine,
  type NewAllocationLineRow,
} from "../../db/repo/allocations";
import {
  findBatchesByIds,
  findBatchesLandedBetween,
  insertBatches,
  type NewBatchRow,
} from "../../db/repo/batches";
import { logEvent } from "../../db/repo/events";
import type { AllocationLineRecord, AllocationRecord, BatchRecord } from "../../db/repo/mappers";
import { findPartners, lockPartnerRows } from "../../db/repo/partners";
import { ConflictError, NotFoundError, ValidationError } from "../../shared/errors";
import { newId } from "../../shared/id";
import type { OfferRecord } from "../../db/repo/mappers";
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

export interface AllocationLineDetail extends AllocationLineRecord {
  partnerName: string;
  species: string | null;
  grade: BatchRecord["grade"] | null;
  batchKg: number | null;
}

export type AllocationDetail = AllocationRecord & { items: AllocationLineDetail[] };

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
      throw new NotFoundError("Ada batch_id yang tidak ditemukan.", "BATCH_NOT_FOUND");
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

async function enrichAllocationLines(
  db: ReturnType<typeof getDb>,
  lines: AllocationLineRecord[],
): Promise<AllocationLineDetail[]> {
  if (lines.length === 0) return [];
  const batchIds = [...new Set(lines.map((line) => line.batchId))];
  const [partnerList, batchList] = await Promise.all([
    findPartners(db),
    findBatchesByIds(db, batchIds),
  ]);
  const partnerById = new Map(partnerList.map((p) => [p.id, p]));
  const batchById = new Map(batchList.map((b) => [b.id, b]));
  return lines.map((line) => {
    const partner = partnerById.get(line.partnerId);
    const batch = batchById.get(line.batchId);
    return {
      ...line,
      partnerName: partner?.name ?? line.partnerId,
      species: batch?.species ?? null,
      grade: batch?.grade ?? null,
      batchKg: batch?.kg ?? null,
    };
  });
}

export async function listAllocations(): Promise<AllocationDetail[]> {
  const db = getDb();
  const rows = await findAllocations(db);
  if (rows.length === 0) return [];
  const allLines = await findAllocationLinesByAllocationIds(
    db,
    rows.map((row) => row.id),
  );
  const enriched = await enrichAllocationLines(db, allLines);
  const byAllocation = new Map<string, AllocationLineDetail[]>();
  for (const line of enriched) {
    const group = byAllocation.get(line.allocationId) ?? [];
    group.push(line);
    byAllocation.set(line.allocationId, group);
  }
  return rows.map((row) => ({ ...row, items: byAllocation.get(row.id) ?? [] }));
}

export async function getAllocation(id: string): Promise<AllocationDetail | null> {
  const db = getDb();
  const alloc = await findAllocation(db, id);
  if (!alloc) return null;
  const lines = await findAllocationLines(db, id);
  return { ...alloc, items: await enrichAllocationLines(db, lines) };
}

export interface AllocationLineRevision {
  lineId: string;
  kg?: number;
  pricePerKg?: number;
}

/** Revisi kg/harga pada draft alokasi sebelum Approval Gate dibuka (panah revisi Gambar 2). */
export async function reviseAllocationLines(
  allocationId: string,
  edits: AllocationLineRevision[],
): Promise<AllocationDetail> {
  await getDb().transaction(async (tx) => {
    const alloc = await findAllocationForUpdate(tx, allocationId);
    if (!alloc) throw new NotFoundError("Alokasi tidak ditemukan.", "ALLOCATION_NOT_FOUND");
    if (alloc.status !== "draft") {
      throw new ConflictError(
        `Alokasi berstatus ${alloc.status}, tidak bisa direvisi.`,
        "INVALID_STATE_TRANSITION",
      );
    }
    await lockPartnerRows(tx);
    const partnerList = await findPartners(tx);
    const currentLines = await findAllocationLines(tx, allocationId);
    const lineById = new Map(currentLines.map((line) => [line.id, line]));
    const editById = new Map<string, AllocationLineRevision>();

    for (const edit of edits) {
      if (!lineById.has(edit.lineId)) {
        throw new ValidationError(
          `Baris alokasi ${edit.lineId} tidak ditemukan pada alokasi ini.`,
          "VALIDATION_ERROR",
          [{ field: "line_id", message: "Baris alokasi tidak ditemukan pada alokasi ini." }],
        );
      }
      editById.set(edit.lineId, edit);
    }

    const proposed = currentLines.map((line) => {
      const edit = editById.get(line.id);
      return {
        partnerId: line.partnerId,
        kg: edit?.kg ?? line.kg,
      };
    });
    const used = await usedPartnerCapacity(tx, { excludeAllocationId: allocationId });
    assertCapacityAvailable(partnerList, used, proposed);

    for (const edit of edits) {
      if (edit.kg !== undefined || edit.pricePerKg !== undefined) {
        await updateAllocationLine(tx, edit.lineId, {
          kg: edit.kg,
          pricePerKg: edit.pricePerKg,
        });
      }
    }
    await logEvent(tx, "allocation.revised", allocationId, { edits });
  });

  const detail = await getAllocation(allocationId);
  if (!detail) throw new NotFoundError("Alokasi tidak ditemukan.", "ALLOCATION_NOT_FOUND");
  return detail;
}

/** Approve rencana lalu terbitkan penawaran, satu transaksi: tidak ada alokasi approved tanpa offer. */
export async function approveAllocation(id: string): Promise<AllocationApproval> {
  return getDb().transaction(async (tx) => {
    const alloc = await findAllocationForUpdate(tx, id);
    if (!alloc) throw new NotFoundError("Alokasi tidak ditemukan.", "ALLOCATION_NOT_FOUND");
    if (alloc.status !== "draft") {
      throw new ConflictError(
        `Alokasi berstatus ${alloc.status}, tidak bisa approve.`,
        "INVALID_STATE_TRANSITION",
      );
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
