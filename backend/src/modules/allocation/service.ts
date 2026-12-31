import { getDb } from "../../db/client";
import { env } from "../../config/env";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import { enqueueNotification } from "../notifications/service";
import type { AuditContext } from "../../shared/agent";
import {
  deleteAllocationDraft,
  findAllocation,
  findAllocationForUpdate,
  findAllocationLines,
  findAllocationLinesByAllocationIds,
  findAllocations,
  findDraftAllocationsCreatedBefore,
  insertAllocation,
  insertAllocationLines,
  markAllocationApproved,
  sumCommittedKgByBatch,
  updateAllocationLine,
  type NewAllocationLineRow,
} from "../../db/repo/allocations";
import {
  deleteBatchRow,
  findBatch,
  findBatchesByIds,
  findBatchesLandedBetween,
  findGradeABatches,
  insertBatches,
  lockBatchRow,
  updateBatchFields,
  updateBatchGrade,
  type BatchUpdatePatch,
  type NewBatchRow,
} from "../../db/repo/batches";
import { findOffers } from "../../db/repo/offers";
import { findDeals } from "../../db/repo/deals";
import { logEvent } from "../../db/repo/events";
import type { AllocationLineRecord, AllocationRecord, BatchRecord } from "../../db/repo/mappers";
import { findPartners, lockPartnerRows } from "../../db/repo/partners";
import { ConflictError, NotFoundError, ValidationError } from "../../shared/errors";
import { newId } from "../../shared/id";
import type { OfferRecord } from "../../db/repo/mappers";
import type { BatchInput } from "../../shared/schemas";
import { buildCandidates, supplyBatchOf } from "../demand/service";
import type { RedistributedOffer } from "../offers/outcome";
import { dispatchOffers, expireOffersForBatchInTx } from "../offers/service";
import {
  assertCapacityAvailable,
  jakartaDayRange,
  usedPartnerCapacity,
} from "../partners/capacity";
import { allocate, type AllocationLineDraft } from "./allocate";
import { byUrgency, isStale, remainingMinutes, urgency } from "./freshness";
import { allocationReadyMessage, autoDowngradeMessage, type AllocationReadyLine } from "./messages";

/**
 * Aturan cadangan saat pelelang diam (menit). Default 0 = MATI: auto-approve
 * harus diaktifkan eksplisit lewat env ALLOCATION_AUTO_APPROVE_MINUTES.
 */
export const AUTO_APPROVE_MINUTES_DEFAULT = 0;
/** Batas aman auto-approve per putaran scheduler. */
export const MAX_AUTO_APPROVE_PER_TICK = 5;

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
  return getDb().transaction(async (tx) => {
    await insertBatches(tx, rows);
    for (const row of rows) await logEvent(tx, "batch.confirmed", row.id, row, ctx);
    return rows;
  });
}

export async function updateBatch(
  batchId: string,
  patch: BatchUpdatePatch,
  ctx?: AuditContext,
): Promise<BatchRecord> {
  return getDb().transaction(async (tx) => {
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

export async function planAllocation(
  batchIds: string[],
  ctx?: AuditContext,
): Promise<AllocationPlan> {
  return getDb().transaction(async (tx) => {
    // Mutex kapasitas dulu: draft, offer aktif, dan deal hari ini ikut dihitung,
    // bukan cuma baris di rencana ini.
    await lockPartnerRows(tx);
    const batchRows = await findBatchesByIds(tx, batchIds);
    if (batchRows.length !== batchIds.length) {
      throw new NotFoundError("Ada batch_id yang tidak ditemukan.", "BATCH_NOT_FOUND");
    }
    const used = await usedPartnerCapacity(tx);
    const committed = await sumCommittedKgByBatch(
      tx,
      batchRows.map((batch) => batch.id),
    );
    const now = new Date();
    const lines: AllocationLineDraft[] = [];
    const messageLines: AllocationReadyLine[] = [];
    // Batch yang paling cepat turun mutu dikerjakan lebih dulu supaya mitra
    // terbatas jatuh ke batch paling mendesak, bukan urutan input. Batch
    // expired tidak ikut dialokasikan.
    const eligible = batchRows.filter((batch) => batch.status !== "expired");
    for (const batch of byUrgency(eligible, now)) {
      const remaining = Math.max(0, batch.kg - (committed.get(batch.id) ?? 0));
      if (remaining <= 0) continue;
      const supply = { ...supplyBatchOf(batch), kg: remaining };
      const candidates = await buildCandidates(tx, supply, {
        usedCapacity: used,
        boundPartnerId: batch.boundPartnerId,
      });
      const batchLines = allocate(supply, candidates).map((line) => ({
        ...line,
        reason: `${line.reason} Kesegaran: ${urgency(batch, now)} (sisa ${remainingMinutes(batch, now)} menit).`,
      }));
      // Batch berikutnya dalam rencana yang sama ikut melihat kg yang baru dipakai.
      for (const line of batchLines) {
        used.set(line.partnerId, (used.get(line.partnerId) ?? 0) + line.kg);
      }
      for (const line of batchLines) {
        messageLines.push({
          partnerName: line.partnerName,
          species: batch.species,
          grade: batch.grade,
          kg: line.kg,
          pricePerKg: line.pricePerKg,
        });
      }
      lines.push(...batchLines);
    }
    // Rencana kosong tetap disimpan supaya pelelang lihat tidak ada mitra cocok;
    // sisa kg batch yang belum teralokasi tetap terlihat di supply.list.
    const allocationId = newId();
    await insertAllocation(tx, { id: allocationId, status: "draft" });
    await insertAllocationLines(
      tx,
      lines.map((line) => toLineRow(allocationId, line)),
    );
    await logEvent(tx, "allocation.planned", allocationId, { lines }, ctx);
    // Communicate: pelelang hanya dikabari hal yang butuh keputusannya. Rencana
    // draft butuh approval gate, jadi pelelang harus tahu ada yang menunggu.
    await enqueueNotification(tx, {
      partnerId: PELELANG_ID,
      text: allocationReadyMessage({
        allocationId,
        totalKg: lines.reduce((sum, line) => sum + line.kg, 0),
        lines: messageLines,
      }),
      dedupeKey: `allocation-planned:${allocationId}`,
    });
    return { id: allocationId, status: "draft" as const, items: lines };
  });
}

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

/** Approve rencana lalu terbitkan penawaran, satu transaksi: tidak ada alokasi approved tanpa offer. */
export async function approveAllocation(
  id: string,
  ctx?: AuditContext,
): Promise<AllocationApproval> {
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
    await logEvent(tx, "allocation.approved", id, {}, ctx);
    const offers = await dispatchOffers(tx, id, ctx);
    return { id, status: "approved" as const, offers };
  });
}

export interface DowngradeResult {
  batch: BatchRecord;
  expiredOffers: string[];
  redistributed: RedistributedOffer[];
}

/**
 * Turunkan grade batch (mutu jatuh): grade A jadi B, penawaran aktif yang
 * masih menggantung di-expire, lalu jatahnya dialihkan ke kandidat grade B
 * (pengolah) lewat jalur redistribusi yang sama.
 */
export async function downgradeBatch(
  batchId: string,
  ctx?: AuditContext,
): Promise<DowngradeResult> {
  return getDb().transaction(async (tx) => {
    await lockBatchRow(tx, batchId);
    const batch = await findBatch(tx, batchId);
    if (!batch) throw new NotFoundError("Batch tidak ditemukan.", "BATCH_NOT_FOUND");
    if (batch.grade !== "A") {
      throw new ValidationError(
        `Batch berstatus grade ${batch.grade}, hanya grade A yang bisa diturunkan.`,
        "VALIDATION_ERROR",
      );
    }
    await updateBatchGrade(tx, batchId, "B");
    await logEvent(tx, "batch.downgraded", batchId, { from: batch.grade, to: "B" }, ctx);
    const expired = await expireOffersForBatchInTx(tx, batchId, "batch.downgraded", ctx);
    const fresh = await findBatch(tx, batchId);
    if (!fresh) throw new NotFoundError("Batch tidak ditemukan.", "BATCH_NOT_FOUND");
    return {
      batch: fresh,
      expiredOffers: expired.map((item) => item.expired),
      redistributed: expired
        .map((item) => item.redistributed)
        .filter((item): item is RedistributedOffer => item !== null),
    };
  });
}

export interface AutoApproveResult {
  approved: string[];
  skipped: Array<{ allocationId: string; reason: string }>;
}

/**
 * Aturan cadangan saat pelelang diam: draft alokasi yang dibuat lebih dari
 * `minutes` menit lalu disetujui otomatis supaya ikan tidak menunggu sampai turun
 * mutu. Aturan ini disepakati di awal (env ALLOCATION_AUTO_APPROVE_MINUTES, 0 = mati).
 */
export async function approveStaleAllocations(
  options: { now?: Date; minutes?: number } = {},
): Promise<AutoApproveResult> {
  const minutes = options.minutes ?? AUTO_APPROVE_MINUTES_DEFAULT;
  if (minutes <= 0) return { approved: [], skipped: [] };
  const now = options.now ?? new Date();
  const cutoff = new Date(now.getTime() - minutes * 60_000);
  const stale = await findDraftAllocationsCreatedBefore(getDb(), cutoff);
  const approved: string[] = [];
  const skipped: Array<{ allocationId: string; reason: string }> = [];
  for (const alloc of stale) {
    if (approved.length >= MAX_AUTO_APPROVE_PER_TICK) {
      skipped.push({ allocationId: alloc.id, reason: "batas auto-approve per putaran tercapai" });
      continue;
    }
    try {
      await approveAllocation(alloc.id, {
        actorRole: "system",
        actorId: "scheduler",
        runId: undefined,
      });
      await logEvent(getDb(), "allocation.auto_approved", alloc.id, { minutes });
      await enqueueNotification(getDb(), {
        partnerId: PELELANG_ID,
        text:
          `Aturan cadangan aktif: rencana alokasi ${alloc.id} disetujui otomatis karena ` +
          `tidak ada keputusan pelelang dalam ${minutes} menit. Penawaran sudah dikirim ke mitra.`,
        dedupeKey: `auto-approve:${alloc.id}`,
      });
      approved.push(alloc.id);
    } catch (error) {
      if (!(error instanceof ConflictError) && !(error instanceof ValidationError)) throw error;
      skipped.push({ allocationId: alloc.id, reason: error.message });
    }
  }
  return { approved, skipped };
}

/** Batas aman turun grade otomatis per putaran scheduler. */
export const MAX_AUTO_DOWNGRADE_PER_TICK = 5;

export interface AutoDowngradeOptions {
  now?: Date;
  maxPerTick?: number;
  /** Override env AUTO_DOWNGRADE_ENABLED (dipakai test supaya deterministik). */
  enabled?: boolean;
}

export interface AutoDowngradeResult {
  downgraded: string[];
  skipped: Array<{ batchId: string; reason: string }>;
}

/**
 * Deteksi mutu jatuh otomatis (Adapt): batch grade A yang jendela kesegarannya
 * sudah habis diturunkan ke grade B dan penawaran aktifnya dialihkan ke
 * pengolah lewat jalur downgradeBatch yang sama dengan keputusan manusia.
 *
 * Batch yang sudah punya deal terkunci/settle dilewati: stoknya sudah terjual
 * di harga grade A, jadi menurunkan grade tidak lagi mengubah apa pun.
 */
export async function autoDowngradeStaleBatches(
  options: AutoDowngradeOptions = {},
): Promise<AutoDowngradeResult> {
  const result: AutoDowngradeResult = { downgraded: [], skipped: [] };
  const enabled = options.enabled ?? env.AUTO_DOWNGRADE_ENABLED;
  if (!enabled) return result;
  const now = options.now ?? new Date();
  const maxPerTick = options.maxPerTick ?? MAX_AUTO_DOWNGRADE_PER_TICK;
  const db = getDb();
  const [batchRows, dealRows] = await Promise.all([findGradeABatches(db), findDeals(db)]);
  const dealtBatchIds = new Set(
    dealRows
      .filter((deal) => deal.status === "locked" || deal.status === "settled")
      .map((deal) => deal.batchId),
  );
  let processed = 0;
  for (const batch of batchRows) {
    if (!isStale(batch, now)) continue;
    if (dealtBatchIds.has(batch.id)) {
      result.skipped.push({ batchId: batch.id, reason: "sudah ada deal terkunci" });
      continue;
    }
    if (processed >= maxPerTick) {
      result.skipped.push({
        batchId: batch.id,
        reason: "batas auto-downgrade per putaran tercapai",
      });
      continue;
    }
    processed += 1;
    const left = remainingMinutes(batch, now);
    try {
      await downgradeBatch(batch.id, { actorRole: "system", actorId: "scheduler" });
      await logEvent(db, "batch.auto_downgraded", batch.id, {
        remaining_minutes: left,
        from: "A",
        to: "B",
      });
      await enqueueNotification(db, {
        partnerId: PELELANG_ID,
        text: autoDowngradeMessage({
          species: batch.species,
          kg: batch.kg,
          remainingMinutes: left,
        }),
        dedupeKey: `auto-downgrade:${batch.id}`,
      });
      result.downgraded.push(batch.id);
    } catch (error) {
      if (!(error instanceof ConflictError) && !(error instanceof ValidationError)) throw error;
      result.skipped.push({ batchId: batch.id, reason: error.message });
    }
  }
  return result;
}
