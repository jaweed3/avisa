import { env } from "../../config/env";
import { getDb } from "../../db/client";
import {
  findAllocationForUpdate,
  findAllocationLines,
  findDraftAllocationsCreatedBefore,
  markAllocationApproved,
  markAllocationDone,
} from "../../db/repo/allocations";
import {
  findBatch,
  findGradeABatches,
  lockBatchRow,
  updateBatchGrade,
} from "../../db/repo/batches";
import { findDeals } from "../../db/repo/deals";
import { logEvent } from "../../db/repo/events";
import type { BatchRecord, OfferRecord } from "../../db/repo/mappers";
import { findPartners, lockPartnerRows } from "../../db/repo/partners";
import { cancelAllocationApprovePendings } from "../../db/repo/wa";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import type { AuditContext } from "../../shared/agent";
import { ConflictError, NotFoundError, ValidationError } from "../../shared/errors";
import { enqueueNotification } from "../notifications/service";
import { dispatchOffers, expireOffersForBatchInTx } from "../offers/service";
import type { RedistributedOffer } from "../offers/outcome";
import { assertCapacityAvailable, usedPartnerCapacity } from "../partners/capacity";
import { isStale, remainingMinutes } from "./freshness";
import { autoApproveBlockedByWaMessage, autoDowngradeMessage } from "./messages";
import { getAllocation, type AllocationDetail } from "./queries";

/**
 * Aturan cadangan saat pelelang diam (menit). Default 0 = MATI: auto-approve
 * harus diaktifkan eksplisit lewat env ALLOCATION_AUTO_APPROVE_MINUTES.
 */
export const AUTO_APPROVE_MINUTES_DEFAULT = 0;
/** Batas aman auto-approve per putaran scheduler. */
export const MAX_AUTO_APPROVE_PER_TICK = 5;

export interface AllocationApproval {
  id: string;
  status: "approved";
  offers: OfferRecord[];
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
    await cancelAllocationApprovePendings(tx, id);
    await logEvent(tx, "allocation.approved", id, {}, ctx);
    const offers = await dispatchOffers(tx, id, ctx);
    return { id, status: "approved" as const, offers };
  });
}

export async function completeAllocation(
  id: string,
  ctx?: AuditContext,
): Promise<AllocationDetail> {
  await getDb().transaction(async (tx) => {
    const alloc = await findAllocationForUpdate(tx, id);
    if (!alloc) throw new NotFoundError("Alokasi tidak ditemukan.", "ALLOCATION_NOT_FOUND");
    if (alloc.status !== "approved") {
      throw new ConflictError(
        `Alokasi berstatus ${alloc.status}, hanya alokasi approved yang bisa ditandai selesai.`,
        "INVALID_STATE_TRANSITION",
      );
    }
    await markAllocationDone(tx, id);
    await logEvent(tx, "allocation.completed", id, { manual: true }, ctx);
  });
  const detail = await getAllocation(id);
  if (!detail) throw new NotFoundError("Alokasi tidak ditemukan.", "ALLOCATION_NOT_FOUND");
  return detail;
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
          `Aturan cadangan aktif: rencana alokasi disetujui otomatis karena ` +
          `tidak ada keputusan pelelang dalam ${minutes} menit. Penawaran sudah dikirim ke mitra.`,
        dedupeKey: `auto-approve:${alloc.id}`,
      });
      approved.push(alloc.id);
    } catch (error) {
      if (!(error instanceof ConflictError) && !(error instanceof ValidationError)) throw error;
      skipped.push({ allocationId: alloc.id, reason: error.message });
      // Aturan cadangan tidak boleh berhenti senyap: kalau penyebabnya nomor WhatsApp mitra,
      // pelelang harus tahu supaya bisa melengkapi nomor lalu approve manual.
      if (error.code === "PARTNER_WA_MISSING" || error.code === "PARTNER_WA_UNVERIFIED") {
        await enqueueNotification(getDb(), {
          partnerId: PELELANG_ID,
          text: autoApproveBlockedByWaMessage({ allocationId: alloc.id, reason: error.message }),
          dedupeKey: `auto-approve-blocked:${alloc.id}`,
        });
      }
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
