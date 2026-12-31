import { getDb } from "../../db/client";
import {
  findAllocation,
  findAllocationLines,
  findAllocationLinesByAllocationIds,
  findAllocations,
} from "../../db/repo/allocations";
import { findBatchesByIds } from "../../db/repo/batches";
import type { AllocationLineRecord, AllocationRecord, BatchRecord } from "../../db/repo/mappers";
import { findPartners } from "../../db/repo/partners";

export interface AllocationLineDetail extends AllocationLineRecord {
  partnerName: string;
  species: string | null;
  grade: BatchRecord["grade"] | null;
  batchKg: number | null;
}

export type AllocationDetail = AllocationRecord & { items: AllocationLineDetail[] };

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
