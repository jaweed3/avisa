import { getDb } from "../../db/client";
import {
  deleteAllocationDraft,
  findAllocationForUpdate,
  findAllocationLines,
  insertAllocation,
  insertAllocationLines,
  sumCommittedKgByBatch,
  updateAllocationLine,
  type NewAllocationLineRow,
} from "../../db/repo/allocations";
import { findBatchesByIds, lockBatchRow } from "../../db/repo/batches";
import { logEvent } from "../../db/repo/events";
import { findPartners, lockPartnerRows } from "../../db/repo/partners";
import type { AuditContext } from "../../shared/agent";
import { ConflictError, NotFoundError, ValidationError } from "../../shared/errors";
import { newId } from "../../shared/id";
import { assertCapacityAvailable, usedPartnerCapacity } from "../partners/capacity";
import { assertPartnersWaReady } from "../partners/wa-readiness";
import { getAllocation, type AllocationDetail } from "./queries";

export interface ManualAllocationLineInput {
  batchId: string;
  partnerId: string;
  kg: number;
  pricePerKg: number;
  reason?: string;
}

/** Buat draft alokasi manual multi-baris agar operasional tetap berjalan saat AI offline. */
export async function createManualAllocation(
  items: ManualAllocationLineInput[],
  ctx?: AuditContext,
): Promise<AllocationDetail> {
  const allocationId = await getDb().transaction(async (tx) => {
    await lockPartnerRows(tx);
    const partnerList = await findPartners(tx);
    const partnerById = new Map(partnerList.map((p) => [p.id, p]));
    const batchIds = [...new Set(items.map((item) => item.batchId))];
    for (const bId of batchIds) await lockBatchRow(tx, bId);
    const batchRows = await findBatchesByIds(tx, batchIds);
    const batchById = new Map(batchRows.map((b) => [b.id, b]));
    const committed = await sumCommittedKgByBatch(tx, batchIds);
    const used = await usedPartnerCapacity(tx);

    const requestedByBatch = new Map<string, number>();
    const lineRows: NewAllocationLineRow[] = [];

    for (let i = 0; i < items.length; i++) {
      const entry = items[i]!;
      const batch = batchById.get(entry.batchId);
      if (!batch) {
        throw new NotFoundError(`Baris ${i + 1}: batch tidak ditemukan.`, "BATCH_NOT_FOUND");
      }
      if (batch.status === "expired") {
        throw new ConflictError(
          `Baris ${i + 1}: batch ${batch.species} sudah kedaluwarsa.`,
          "INVALID_STATE_TRANSITION",
        );
      }
      const partner = partnerById.get(entry.partnerId);
      if (!partner) {
        throw new NotFoundError(`Baris ${i + 1}: mitra tidak ditemukan.`, "PARTNER_NOT_FOUND");
      }
      if (!partner.grades.includes(batch.grade)) {
        throw new ValidationError(
          `Baris ${i + 1}: ${partner.name} tidak menerima Grade ${batch.grade}.`,
          "VALIDATION_ERROR",
        );
      }
      const nextBatchKg = (requestedByBatch.get(batch.id) ?? 0) + entry.kg;
      const remaining = Math.max(0, batch.kg - (committed.get(batch.id) ?? 0));
      if (nextBatchKg > remaining + 1e-9) {
        throw new ConflictError(
          `Baris ${i + 1}: total ${batch.species} (${nextBatchKg} kg) melebihi sisa stok (${remaining} kg).`,
          "CAPACITY_EXCEEDED",
        );
      }
      requestedByBatch.set(batch.id, nextBatchKg);

      lineRows.push({
        id: newId(),
        allocationId: "",
        batchId: batch.id,
        partnerId: partner.id,
        kg: entry.kg,
        pricePerKg: entry.pricePerKg,
        yesterdayPrice: partner.yesterdayPrice,
        tengkulakPrice: partner.tengkulakPrice,
        reason: entry.reason?.trim() || "Disusun manual oleh pelelang (tanpa LLM).",
      });
    }

    assertCapacityAvailable(
      partnerList,
      used,
      lineRows.map((l) => ({ partnerId: l.partnerId, kg: l.kg })),
    );
    // Mode baileys: mitra yang nomor WhatsApp-nya belum siap ditolak sejak awal,
    // bukan baru ketahuan saat approve.
    await assertPartnersWaReady(
      tx,
      lineRows.map((l) => l.partnerId),
    );

    const id = newId();
    await insertAllocation(tx, { id, status: "draft" });
    await insertAllocationLines(
      tx,
      lineRows.map((row) => ({ ...row, allocationId: id })),
    );
    await logEvent(tx, "allocation.planned", id, { manual: true, count: lineRows.length }, ctx);
    return id;
  });

  const detail = await getAllocation(allocationId);
  if (!detail) throw new NotFoundError("Alokasi tidak ditemukan.", "ALLOCATION_NOT_FOUND");
  return detail;
}

/** Hapus draft alokasi sebelum disetujui pelelang; reservasi stok/kapasitas otomatis bebas. */
export async function deleteDraftAllocation(
  allocationId: string,
  ctx?: AuditContext,
): Promise<{ id: string }> {
  return getDb().transaction(async (tx) => {
    const alloc = await findAllocationForUpdate(tx, allocationId);
    if (!alloc) throw new NotFoundError("Alokasi tidak ditemukan.", "ALLOCATION_NOT_FOUND");
    if (alloc.status !== "draft") {
      throw new ConflictError(
        `Alokasi berstatus ${alloc.status}, hanya draft yang bisa dihapus.`,
        "INVALID_STATE_TRANSITION",
      );
    }
    await deleteAllocationDraft(tx, allocationId);
    await logEvent(tx, "allocation.deleted", allocationId, { id: allocationId }, ctx);
    return { id: allocationId };
  });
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
  ctx?: AuditContext,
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
        batchId: line.batchId,
        partnerId: line.partnerId,
        kg: edit?.kg ?? line.kg,
      };
    });
    const batchIds = [...new Set(proposed.map((line) => line.batchId))];
    for (const bId of batchIds) await lockBatchRow(tx, bId);
    const batchRows = await findBatchesByIds(tx, batchIds);
    const batchById = new Map(batchRows.map((b) => [b.id, b]));
    const committed = await sumCommittedKgByBatch(tx, batchIds);
    const oldByBatch = new Map<string, number>();
    for (const old of currentLines) {
      oldByBatch.set(old.batchId, (oldByBatch.get(old.batchId) ?? 0) + old.kg);
    }
    const nextByBatch = new Map<string, number>();
    for (const line of proposed) {
      nextByBatch.set(line.batchId, (nextByBatch.get(line.batchId) ?? 0) + line.kg);
    }
    for (const [bId, reqKg] of nextByBatch.entries()) {
      const batch = batchById.get(bId);
      if (!batch) continue;
      const otherCommitted = Math.max(0, (committed.get(bId) ?? 0) - (oldByBatch.get(bId) ?? 0));
      const available = Math.max(0, batch.kg - otherCommitted);
      if (reqKg > available + 1e-9) {
        throw new ConflictError(
          `Total ${batch.species} (${reqKg} kg) melebihi sisa stok (${available} kg).`,
          "CAPACITY_EXCEEDED",
        );
      }
    }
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
    await logEvent(tx, "allocation.revised", allocationId, { edits }, ctx);
  });

  const detail = await getAllocation(allocationId);
  if (!detail) throw new NotFoundError("Alokasi tidak ditemukan.", "ALLOCATION_NOT_FOUND");
  return detail;
}
