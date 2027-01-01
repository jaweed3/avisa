import { getDb } from "../../db/client";
import { sumCommittedKgByBatch } from "../../db/repo/allocations";
import {
  deleteBatchRow,
  findBatch,
  findBatchesLandedBetween,
  insertBatches,
  lockBatchRow,
  updateBatchFields,
  type BatchUpdatePatch,
  type NewBatchRow,
} from "../../db/repo/batches";
import { logEvent } from "../../db/repo/events";
import type { BatchRecord } from "../../db/repo/mappers";
import { findOffers } from "../../db/repo/offers";
import { lockPartnerRows } from "../../db/repo/partners";
import type { AuditContext } from "../../shared/agent";
import { ConflictError, NotFoundError } from "../../shared/errors";
import { newId } from "../../shared/id";
import type { BatchInput } from "../../shared/schemas";
import { jakartaDayRange } from "../partners/capacity";
import { matchPartnerWaitlist } from "../requests/service";

export async function confirmBatches(
  inputs: BatchInput[],
  ctx?: AuditContext,
): Promise<NewBatchRow[]> {
  const rows: NewBatchRow[] = inputs.map((b) => ({
    id: newId(),
    species: b.species,
    kg: b.kg,
    grade: b.grade,
    ice: b.ice,
    status: "confirmed",
    askPricePerKg: b.askPricePerKg ?? null,
    boundPartnerId: b.boundPartnerId ?? null,
    boundReason: b.boundReason ?? null,
    originLabel: b.originLabel ?? null,
    conditionNote: b.conditionNote ?? null,
    photos: b.photos ?? [],
    landedAt: new Date(),
  }));
  const created = await getDb().transaction(async (tx) => {
    await insertBatches(tx, rows);
    for (const row of rows) await logEvent(tx, "batch.confirmed", row.id, row, ctx);
    return rows;
  });
  // Intake baru adalah pemicu antrean: mitra yang sudah menunggu dicarikan
  // lebih dulu sebelum stok direncanakan bebas atau diminta mitra baru.
  await matchPartnerWaitlist(new Date(), {}, ctx);
  return created;
}

export async function updateBatch(
  batchId: string,
  patch: BatchUpdatePatch,
  ctx?: AuditContext,
): Promise<BatchRecord> {
  return getDb().transaction(async (tx) => {
    // Mutex partner dulu: ubah kg/spesies/grade tidak boleh balapan dengan
    // plan, hold, match antrean, atau alokasi manual yang membaca availability.
    await lockPartnerRows(tx);
    await lockBatchRow(tx, batchId);
    const batch = await findBatch(tx, batchId);
    if (!batch) throw new NotFoundError("Batch tidak ditemukan.", "BATCH_NOT_FOUND");
    if (patch.kg !== undefined) {
      const committed = await sumCommittedKgByBatch(tx, [batchId]);
      const allocatedKg = committed.get(batchId) ?? 0;
      if (patch.kg < allocatedKg - 1e-9) {
        throw new ConflictError(
          `Berat tidak boleh kurang dari jumlah yang sudah dialokasikan (${allocatedKg} kg).`,
          "CAPACITY_EXCEEDED",
        );
      }
    }
    await updateBatchFields(tx, batchId, patch);
    await logEvent(tx, "batch.updated", batchId, patch, ctx);
    const fresh = await findBatch(tx, batchId);
    if (!fresh) throw new NotFoundError("Batch tidak ditemukan.", "BATCH_NOT_FOUND");
    return fresh;
  });
}

export async function deleteBatch(batchId: string, ctx?: AuditContext): Promise<{ id: string }> {
  return getDb().transaction(async (tx) => {
    await lockPartnerRows(tx);
    await lockBatchRow(tx, batchId);
    const batch = await findBatch(tx, batchId);
    if (!batch) throw new NotFoundError("Batch tidak ditemukan.", "BATCH_NOT_FOUND");
    const committed = await sumCommittedKgByBatch(tx, [batchId]);
    const allocatedKg = committed.get(batchId) ?? 0;
    const batchOffers = await findOffers(tx, { batchId });
    const hasActiveOffer = batchOffers.some(
      (o) => o.status === "sent" || o.status === "negotiating",
    );
    if (allocatedKg > 0 || hasActiveOffer) {
      throw new ConflictError(
        `Batch tidak bisa dihapus karena sudah dialokasikan (${allocatedKg} kg) atau memiliki penawaran aktif.`,
        "INVALID_STATE_TRANSITION",
      );
    }
    await deleteBatchRow(tx, batchId);
    await logEvent(tx, "batch.deleted", batchId, { id: batchId }, ctx);
    return { id: batchId };
  });
}

export interface SupplyItem {
  batch: BatchRecord;
  allocatedKg: number;
  remainingKg: number;
}

/**
 * Supply hari ini (Asia/Jakarta) beserta kg yang masih terikat (draft, offer aktif,
 * deal terkunci) dan sisa yang bebas direncanakan. Sisa ini yang menjadi batas
 * susun ulang alokasi walau batch baru masuk di tengah proses.
 */
export async function listSupply(now = new Date()): Promise<SupplyItem[]> {
  const db = getDb();
  const { start, end } = jakartaDayRange(now);
  const batchRows = await findBatchesLandedBetween(db, start, end);
  const committed = await sumCommittedKgByBatch(
    db,
    batchRows.map((b) => b.id),
  );
  return batchRows.map((batch) => {
    const allocatedKg = committed.get(batch.id) ?? 0;
    return { batch, allocatedKg, remainingKg: Math.max(0, batch.kg - allocatedKg) };
  });
}
