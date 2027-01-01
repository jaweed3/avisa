import { agentInitiativeEnabled, liveEnvNumber } from "../../config/env";
import { getDb } from "../../db/client";
import { insertAgentRun, insertTrace, patchAgentRun } from "../../db/repo/agent";
import {
  insertAllocation,
  insertAllocationLines,
  sumCommittedKgByBatch,
} from "../../db/repo/allocations";
import {
  findBatch,
  findBatchesLandedBetween,
  lockBatchRow,
  updateBatchGrade,
} from "../../db/repo/batches";
import { findDemands } from "../../db/repo/demands";
import { logEvent } from "../../db/repo/events";
import {
  countCriticalBatchAlertsBetween,
  findCriticalBatchAlertForUpdate,
  findCriticalBatchAlertsForBatch,
  findExpiredCriticalBatchAlerts,
  insertCriticalBatchAlert,
  updateCriticalBatchAlert,
  type CriticalBatchAlertRecord,
} from "../../db/repo/initiative";
import type { BatchRecord } from "../../db/repo/mappers";
import { findActiveOffers } from "../../db/repo/offers";
import { findPartner, findPartners, lockPartnerRows } from "../../db/repo/partners";
import { findWaitingWaitlist, type PartnerWaitlistRecord } from "../../db/repo/requests";
import { cancelRescuePendings, findPelelangUserId, upsertRescuePending } from "../../db/repo/wa";
import type { Executor } from "../../db/types";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import type { AuditContext } from "../../shared/agent";
import { ConflictError, NotFoundError } from "../../shared/errors";
import { newId } from "../../shared/id";
import type { Grade, Partner } from "../../shared/schemas";
import { negoFloor } from "../allocation/allocate";
import { remainingMinutes } from "../allocation/freshness";
import { demandWindowFor, offerPriceFor } from "../demand/demand";
import { enqueueNotification } from "../notifications/service";
import { dispatchOffers } from "../offers/dispatch";
import { formatKg, formatRupiah } from "../offers/messages";
import { jakartaDayRange, usedPartnerCapacity } from "../partners/capacity";

const EPSILON = 1e-9;
export const CRITICAL_BATCH_THRESHOLD_MINUTES = 60;
export const CRITICAL_BATCH_COOLDOWN_MINUTES = 30;
export const CRITICAL_BATCH_DAILY_MAX = 20;

export interface RescueOption {
  partner: Partner;
  waitlist: PartnerWaitlistRecord | null;
  grade: Grade;
  kg: number;
  pricePerKg: number;
  subtotal: number;
  downgrade: boolean;
  belowFloor: boolean;
}

export interface CriticalBatchAlertResult {
  alert: CriticalBatchAlertRecord;
  batch: BatchRecord;
  option: RescueOption;
  backup: RescueOption | null;
  message: string;
}

export interface CriticalBatchScanResult {
  alerts: CriticalBatchAlertResult[];
  scanned: number;
  skipped: number;
}

export interface CriticalBatchScanOptions {
  now?: Date;
  thresholdMinutes?: number;
  cooldownMinutes?: number;
  dailyMax?: number;
  enabled?: boolean;
}

function normalizeSpecies(raw: string): string {
  return raw.toLowerCase().trim().replace(/\s+/g, " ");
}

function signatureOf(batch: BatchRecord, freeKg: number, option: RescueOption): string {
  return [
    batch.id,
    batch.species,
    batch.grade,
    freeKg.toFixed(3),
    option.partner.id,
    option.kg.toFixed(3),
    option.pricePerKg,
    option.downgrade ? "downgrade" : "same-grade",
  ].join(":");
}

async function buildOptions(
  exec: Executor,
  batch: BatchRecord,
  freeKg: number,
  now: Date,
  hasActiveOffer: boolean,
): Promise<RescueOption[]> {
  const [partnerList, demands, used, waiting] = await Promise.all([
    findPartners(exec),
    findDemands(exec),
    usedPartnerCapacity(exec, { now }),
    findWaitingWaitlist(exec, now),
  ]);
  const targetGrades: Grade[] = batch.grade === "A" && !hasActiveOffer ? ["A", "B"] : [batch.grade];
  const options: RescueOption[] = [];

  for (const grade of targetGrades) {
    const downgrade = grade !== batch.grade;
    for (const partner of partnerList) {
      if (batch.boundPartnerId && batch.boundPartnerId !== partner.id) continue;
      if (!partner.grades.includes(grade)) continue;
      const pseudoBatch = {
        id: batch.id,
        species: batch.species,
        kg: batch.kg,
        grade,
        askPricePerKg: downgrade ? null : batch.askPricePerKg,
      };
      const window = demandWindowFor(partner, pseudoBatch, demands);
      const usedKg = used.get(partner.id) ?? 0;
      const capacityFreeKg = Math.max(0, partner.capacityKg - usedKg);
      if (capacityFreeKg <= EPSILON) continue;
      const waitlist =
        waiting.find(
          (entry) =>
            entry.partnerId === partner.id &&
            normalizeSpecies(entry.species) === normalizeSpecies(batch.species) &&
            (entry.grade === null || entry.grade === grade) &&
            !(entry.lastStockSignature ?? "").includes(`${batch.id}:`),
        ) ?? null;
      const demandRemainingKg = Math.max(0, Math.min(capacityFreeKg, window.kgPerDay - usedKg));
      const kgCap = waitlist ? Math.min(capacityFreeKg, waitlist.remainingKg) : demandRemainingKg;
      const kg = Math.min(freeKg, kgCap);
      if (kg <= EPSILON) continue;
      const quotePrice = offerPriceFor(partner, pseudoBatch);
      const ceiling = window.ceilingPricePerKg > 0 ? window.ceilingPricePerKg : partner.basePrice;
      const pricePerKg =
        waitlist?.proposedPricePerKg ?? Math.min(quotePrice, waitlist?.maxPricePerKg ?? ceiling);
      if (pricePerKg <= 0) continue;
      // Tanpa antrean dan tanpa kebutuhan yang cocok, mitra tidak diusulkan
      // hanya karena kapasitasnya kosong.
      if (!waitlist && window.kgPerDay <= 0) continue;
      options.push({
        partner,
        waitlist,
        grade,
        kg,
        pricePerKg,
        subtotal: Math.round(kg * pricePerKg),
        downgrade,
        belowFloor: pricePerKg < negoFloor(quotePrice, partner.tengkulakPrice),
      });
    }
  }

  return options.sort((a, b) => {
    const aWait = a.waitlist ? a.waitlist.seq : Number.POSITIVE_INFINITY;
    const bWait = b.waitlist ? b.waitlist.seq : Number.POSITIVE_INFINITY;
    if (aWait !== bWait) return aWait - bWait;
    const coverage = b.kg / freeKg - a.kg / freeKg;
    if (Math.abs(coverage) > EPSILON) return coverage;
    if (a.downgrade !== b.downgrade) return a.downgrade ? 1 : -1;
    return b.pricePerKg - a.pricePerKg;
  });
}

function alertMessage(input: {
  batch: BatchRecord;
  freeKg: number;
  remaining: number;
  option: RescueOption;
  backup: RescueOption | null;
}): string {
  const { batch, freeKg, remaining, option, backup } = input;
  const consequence =
    batch.grade === "A"
      ? ` Kalau lewat sekitar ${remaining} menit lagi, grade A-nya habis dan turun ke B.`
      : ` Kalau lewat sekitar ${remaining} menit lagi, jendela segarnya habis.`;
  const waitlistText = option.waitlist ? " Mitra ini sedang antre untuk ikan itu." : "";
  const downgradeText = option.downgrade
    ? " Pilihan ini termasuk turun grade ke B dulu, jadi perlu keputusan Bapak/Ibu."
    : "";
  const floorText = option.belowFloor
    ? " Harganya di bawah kisaran yang biasa saya setujui sendiri, jadi belum saya tawarkan."
    : "";
  const backupText = backup
    ? ` Cadangannya ${backup.partner.name} ${formatKg(backup.kg)} di ${formatRupiah(backup.pricePerKg)}/kg.`
    : "";
  return (
    `Untuk Bapak/Ibu pelelang: sisa ${batch.species} grade ${batch.grade} ${formatKg(freeKg)} ` +
    `belum teralokasi, sisa segarnya sekitar ${remaining} menit.${consequence}\n\n` +
    `Pilihan utama saya ${option.partner.name} ${formatKg(option.kg)} ` +
    `di ${formatRupiah(option.pricePerKg)}/kg, subtotalnya *${formatRupiah(option.subtotal)}*.` +
    `${waitlistText}${downgradeText}${floorText}${backupText}\n\n` +
    "Stoknya belum saya tahan dan belum saya tawarkan. Balas YA kalau pilihan utama " +
    "ditawarkan ke mitranya, atau TIDAK kalau belum bisa ya."
  );
}

/** Tutup alert yang masa keputusannya lewat. Diam tidak pernah jadi izin. */
export async function expireCriticalBatchAlerts(now: Date = new Date()): Promise<string[]> {
  const stale = await findExpiredCriticalBatchAlerts(getDb(), now);
  const expired: string[] = [];
  for (const candidate of stale) {
    const didExpire = await getDb().transaction(async (tx) => {
      const alert = await findCriticalBatchAlertForUpdate(tx, candidate.id);
      if (!alert || alert.status !== "pending" || alert.expiresAt > now) return false;
      await updateCriticalBatchAlert(tx, alert.id, { status: "expired", decidedAt: now }, now);
      await cancelRescuePendings(tx, alert.id, now);
      const [batch, partner] = await Promise.all([
        findBatch(tx, alert.batchId),
        findPartner(tx, alert.partnerId),
      ]);
      await enqueueNotification(tx, {
        partnerId: PELELANG_ID,
        text:
          `Untuk Bapak/Ibu pelelang: pilihan penyelamatan ${batch?.species ?? "ikan"} ` +
          `grade ${batch?.grade ?? "-"} ${formatKg(alert.kg)} ke ${partner?.name ?? "mitra"} ` +
          `di ${formatRupiah(alert.pricePerKg)}/kg sudah lewat batas waktunya tanpa keputusan, ` +
          "jadi saya tutup ya. Stoknya belum saya tawarkan ke mitra itu.",
        dedupeKey: `critical-batch-expired:${alert.id}`,
      });
      await logEvent(
        tx,
        "initiative.critical_batch_expired",
        alert.id,
        { batchId: alert.batchId, trigger: "critical_batch" },
        { actorRole: "system", actorId: "scheduler" },
      );
      return true;
    });
    if (didExpire) expired.push(candidate.id);
  }
  return expired;
}

/**
 * Trigger inisiatif batch kritis. Deteksi dan pilihan deterministik dari state
 * DB, bukan cron LLM. Alert hanya mengabari LPI dan menyiapkan pending
 * keputusan; stok tidak ditahan dan tidak ditawarkan sebelum LPI membalas YA.
 */
export async function scanCriticalBatches(
  options: CriticalBatchScanOptions = {},
  ctx?: AuditContext,
): Promise<CriticalBatchScanResult> {
  const now = options.now ?? new Date();
  if (!agentInitiativeEnabled(options.enabled)) return { alerts: [], scanned: 0, skipped: 0 };
  await expireCriticalBatchAlerts(now);
  const threshold =
    options.thresholdMinutes ??
    liveEnvNumber("CRITICAL_BATCH_THRESHOLD_MINUTES", CRITICAL_BATCH_THRESHOLD_MINUTES);
  const cooldown =
    options.cooldownMinutes ??
    liveEnvNumber("CRITICAL_BATCH_COOLDOWN_MINUTES", CRITICAL_BATCH_COOLDOWN_MINUTES);
  const dailyMax =
    options.dailyMax ?? liveEnvNumber("CRITICAL_BATCH_DAILY_MAX", CRITICAL_BATCH_DAILY_MAX);
  if (dailyMax <= 0) return { alerts: [], scanned: 0, skipped: 0 };

  return getDb().transaction(async (tx) => {
    await lockPartnerRows(tx);
    const { start, end } = jakartaDayRange(now);
    const batches = (await findBatchesLandedBetween(tx, start, end))
      .filter((batch) => batch.status === "confirmed" || batch.status === "allocated")
      .sort((a, b) => remainingMinutes(a, now) - remainingMinutes(b, now));
    const committed = await sumCommittedKgByBatch(
      tx,
      batches.map((batch) => batch.id),
    );
    const activeOffers = await findActiveOffers(tx);
    const activeOfferBatchIds = new Set(activeOffers.map((offer) => offer.batchId));
    let budgetUsed = await countCriticalBatchAlertsBetween(tx, start, end);
    const alerts: CriticalBatchAlertResult[] = [];
    let skipped = 0;

    for (const batch of batches) {
      const remaining = remainingMinutes(batch, now);
      const freeKg = Math.max(0, batch.kg - (committed.get(batch.id) ?? 0));
      if (
        remaining <= 0 ||
        remaining > threshold ||
        freeKg <= EPSILON ||
        batch.boundPartnerId !== null
      ) {
        skipped += 1;
        continue;
      }
      if (budgetUsed >= dailyMax) {
        skipped += 1;
        continue;
      }
      const previous = await findCriticalBatchAlertsForBatch(tx, batch.id);
      if (previous.some((alert) => alert.status === "pending")) {
        skipped += 1;
        continue;
      }
      const last = previous[0];
      if (last && now.getTime() - last.createdAt.getTime() < cooldown * 60_000) {
        skipped += 1;
        continue;
      }
      const optionsForBatch = await buildOptions(
        tx,
        batch,
        freeKg,
        now,
        activeOfferBatchIds.has(batch.id),
      );
      const option = optionsForBatch[0];
      if (!option) {
        skipped += 1;
        continue;
      }
      const backup =
        optionsForBatch.find((candidate) => candidate.partner.id !== option.partner.id) ?? null;
      const signature = signatureOf(batch, freeKg, option);
      if (previous.some((alert) => alert.signature === signature && alert.status === "rejected")) {
        skipped += 1;
        continue;
      }
      const alertId = newId();
      const expiresAt = new Date(now.getTime() + Math.max(1, Math.min(15, remaining)) * 60_000);
      const message = alertMessage({ batch, freeKg, remaining, option, backup });
      const alert: CriticalBatchAlertRecord = {
        id: alertId,
        batchId: batch.id,
        signature,
        partnerId: option.partner.id,
        waitlistId: option.waitlist?.id ?? null,
        freeKg,
        kg: option.kg,
        pricePerKg: option.pricePerKg,
        subtotal: option.subtotal,
        downgrade: option.downgrade,
        belowFloor: option.belowFloor,
        remainingMinutes: remaining,
        status: "pending",
        pendingId: null,
        offerId: null,
        expiresAt,
        decidedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      await insertCriticalBatchAlert(tx, alert);
      const pendingId = await upsertRescuePending(tx, {
        actorId: (await findPelelangUserId(tx)) ?? "wa-pelelang",
        alertId,
        batchId: batch.id,
        partnerId: option.partner.id,
        partnerName: option.partner.name,
        species: batch.species,
        grade: option.grade,
        kg: option.kg,
        pricePerKg: option.pricePerKg,
        subtotal: option.subtotal,
        downgrade: option.downgrade,
        belowFloor: option.belowFloor,
        summary:
          `Selamatkan ${batch.species} grade ${option.grade} ${formatKg(option.kg)} ` +
          `ke ${option.partner.name} di ${formatRupiah(option.pricePerKg)}/kg`,
        expiresAt,
        now,
      });
      await updateCriticalBatchAlert(tx, alertId, { pendingId }, now);
      alert.pendingId = pendingId;
      await enqueueNotification(tx, {
        partnerId: PELELANG_ID,
        text: message,
        dedupeKey: `critical-batch:${alertId}`,
      });
      const runId = newId();
      await insertAgentRun(
        tx,
        runId,
        `Trigger batch kritis: sisa ${batch.species} grade ${batch.grade} ${formatKg(freeKg)} ` +
          `dengan sisa segar ${remaining} menit, susun pilihan penyelamatan untuk keputusan pelelang.`,
        [],
        { actorRole: "system", actorId: "scheduler" },
      );
      await insertTrace(tx, {
        runId,
        step: 1,
        tool: "initiative.critical_batch",
        thinking:
          "Deteksi deterministik dari sisa kesegaran dan stok belum terikat. " +
          "Pilihan dari antrean, kebutuhan, kapasitas, dan harga data mitra. " +
          "Stok tidak ditahan sebelum pelelang memutuskan.",
        input: {
          trigger: "critical_batch",
          batchId: batch.id,
          species: batch.species,
          grade: batch.grade,
          freeKg,
          remainingMinutes: remaining,
          thresholdMinutes: threshold,
        },
        output:
          `Pilihan utama ${option.partner.name} ${option.kg}kg di Rp${option.pricePerKg}/kg` +
          `${option.downgrade ? ", termasuk turun grade" : ""}` +
          `${option.belowFloor ? ", harga di bawah kisaran agent" : ""}. ` +
          "Menunggu YA atau TIDAK pelelang, belum ada offer atau deal.",
      });
      await patchAgentRun(tx, runId, { status: "completed" });
      await logEvent(
        tx,
        "initiative.critical_batch_detected",
        alertId,
        {
          trigger: "critical_batch",
          runId,
          batchId: batch.id,
          freeKg,
          remainingMinutes: remaining,
          partnerId: option.partner.id,
          waitlistId: option.waitlist?.id ?? null,
          kg: option.kg,
          pricePerKg: option.pricePerKg,
          downgrade: option.downgrade,
          belowFloor: option.belowFloor,
          backupPartnerId: backup?.partner.id ?? null,
        },
        ctx ?? { actorRole: "system", actorId: "scheduler", runId },
      );
      budgetUsed += 1;
      alerts.push({ alert, batch, option, backup, message });
    }
    return { alerts, scanned: batches.length, skipped };
  });
}

export interface DecideCriticalBatchResult {
  status: "approved" | "rejected";
  alert: CriticalBatchAlertRecord;
  offerId: string | null;
  partnerName: string;
  kg: number;
  pricePerKg: number;
  subtotal: number;
}

/**
 * Keputusan LPI atas alert batch kritis. YA menerbitkan penawaran ke mitra
 * pilihan lewat alokasi approved dan dispatch yang sudah ada; deal baru
 * terkunci bila mitra menerima penawaran itu. TIDAK tidak mengubah stok.
 */
export async function decideCriticalBatchAlert(
  alertId: string,
  decision: "accept" | "reject",
  now: Date = new Date(),
  ctx?: AuditContext,
): Promise<DecideCriticalBatchResult> {
  return getDb().transaction(async (tx) => {
    await lockPartnerRows(tx);
    const alert = await findCriticalBatchAlertForUpdate(tx, alertId);
    if (!alert) throw new NotFoundError("Alert batch kritis tidak ditemukan.", "NOT_FOUND");
    if (alert.status !== "pending" || alert.expiresAt <= now) {
      throw new ConflictError(
        "Pilihan penyelamatan itu sudah tidak menunggu keputusan lagi.",
        "INVALID_STATE_TRANSITION",
      );
    }
    const partner = await findPartner(tx, alert.partnerId);
    const partnerName = partner?.name ?? alert.partnerId;
    if (decision === "reject") {
      await updateCriticalBatchAlert(tx, alert.id, { status: "rejected", decidedAt: now }, now);
      await cancelRescuePendings(tx, alert.id, now);
      await logEvent(
        tx,
        "initiative.critical_batch_rejected",
        alert.id,
        { trigger: "critical_batch", batchId: alert.batchId },
        ctx,
      );
      return {
        status: "rejected" as const,
        alert: { ...alert, status: "rejected" as const, decidedAt: now },
        offerId: null,
        partnerName,
        kg: alert.kg,
        pricePerKg: alert.pricePerKg,
        subtotal: alert.subtotal,
      };
    }

    await lockBatchRow(tx, alert.batchId);
    const batch = await findBatch(tx, alert.batchId);
    if (!batch) throw new NotFoundError("Batch tidak ditemukan.", "BATCH_NOT_FOUND");
    if (
      batch.status === "expired" ||
      batch.status === "draft" ||
      remainingMinutes(batch, now) <= 0 ||
      (batch.boundPartnerId !== null && batch.boundPartnerId !== alert.partnerId)
    ) {
      throw new ConflictError("Batch kritis sudah berubah.", "INVALID_STATE_TRANSITION");
    }
    if (alert.waitlistId) {
      const waitlist = (await findWaitingWaitlist(tx, now)).find(
        (entry) => entry.id === alert.waitlistId,
      );
      if (!waitlist) {
        throw new ConflictError("Antrean mitra pilihan sudah berubah.", "INVALID_STATE_TRANSITION");
      }
    }
    const committed = await sumCommittedKgByBatch(tx, [batch.id]);
    const freeKg = Math.max(0, batch.kg - (committed.get(batch.id) ?? 0));
    if (freeKg + EPSILON < alert.kg) {
      throw new ConflictError("Sisa stok batch kritis sudah berubah.", "INSUFFICIENT_STOCK");
    }
    if (!partner) throw new NotFoundError("Mitra tidak ditemukan.", "PARTNER_NOT_FOUND");
    const used = await usedPartnerCapacity(tx, { now });
    if (alert.kg > partner.capacityKg - (used.get(partner.id) ?? 0) + EPSILON) {
      throw new ConflictError("Kapasitas mitra pilihan sudah berubah.", "CAPACITY_EXCEEDED");
    }
    if (alert.downgrade) {
      if (batch.grade !== "A") {
        throw new ConflictError("Batch sudah tidak grade A.", "INVALID_STATE_TRANSITION");
      }
      const activeOffers = await findActiveOffers(tx);
      if (activeOffers.some((offer) => offer.batchId === batch.id)) {
        throw new ConflictError(
          "Batch sudah punya penawaran aktif, turun grade tidak dijalankan.",
          "INVALID_STATE_TRANSITION",
        );
      }
      await updateBatchGrade(tx, batch.id, "B");
      await logEvent(tx, "batch.downgraded", batch.id, { from: "A", to: "B" }, ctx);
    }
    const allocationId = newId();
    await insertAllocation(tx, { id: allocationId, status: "approved" });
    await insertAllocationLines(tx, [
      {
        id: newId(),
        allocationId,
        batchId: batch.id,
        partnerId: partner.id,
        kg: alert.kg,
        pricePerKg: alert.pricePerKg,
        yesterdayPrice: partner.yesterdayPrice,
        tengkulakPrice: partner.tengkulakPrice,
        reason: `Penyelamatan batch kritis ${batch.species}, disetujui pelelang lewat WhatsApp.`,
      },
    ]);
    const offers = await dispatchOffers(tx, allocationId, ctx);
    const offer = offers[0];
    if (!offer)
      throw new ConflictError(
        "Penawaran penyelamatan gagal diterbitkan.",
        "INVALID_STATE_TRANSITION",
      );
    await updateCriticalBatchAlert(
      tx,
      alert.id,
      { status: "approved", decidedAt: now, offerId: offer.id },
      now,
    );
    await cancelRescuePendings(tx, alert.id, now);
    await logEvent(
      tx,
      "initiative.critical_batch_approved",
      alert.id,
      {
        trigger: "critical_batch",
        batchId: batch.id,
        offerId: offer.id,
        partnerId: partner.id,
        kg: alert.kg,
        pricePerKg: alert.pricePerKg,
        downgrade: alert.downgrade,
        belowFloor: alert.belowFloor,
      },
      ctx,
    );
    return {
      status: "approved" as const,
      alert: { ...alert, status: "approved" as const, decidedAt: now, offerId: offer.id },
      offerId: offer.id,
      partnerName,
      kg: alert.kg,
      pricePerKg: alert.pricePerKg,
      subtotal: alert.subtotal,
    };
  });
}
