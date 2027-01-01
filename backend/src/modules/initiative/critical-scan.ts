import { agentInitiativeEnabled, liveEnvNumber } from "../../config/env";
import { getDb } from "../../db/client";
import { insertAgentRun, insertTrace, patchAgentRun } from "../../db/repo/agent";
import { sumCommittedKgByBatch } from "../../db/repo/allocations";
import { findBatch, findBatchesLandedBetween } from "../../db/repo/batches";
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
import { findActiveOffers } from "../../db/repo/offers";
import { findPartner, lockPartnerRows } from "../../db/repo/partners";
import { cancelRescuePendings, findPelelangUserId, upsertRescuePending } from "../../db/repo/wa";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import type { AuditContext } from "../../shared/agent";
import { newId } from "../../shared/id";
import { remainingMinutes } from "../allocation/freshness";
import { enqueueNotification } from "../notifications/service";
import { formatKg, formatRupiah } from "../offers/messages";
import { jakartaDayRange } from "../partners/capacity";
import {
  EPSILON,
  CRITICAL_BATCH_THRESHOLD_MINUTES,
  CRITICAL_BATCH_COOLDOWN_MINUTES,
  CRITICAL_BATCH_DAILY_MAX,
  CriticalBatchAlertResult,
  CriticalBatchScanResult,
  CriticalBatchScanOptions,
  signatureOf,
  buildOptions,
  alertMessage,
} from "./critical-options";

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
    // Kapasitas tentatif alert dalam scan yang sama: beberapa alert tidak
    // boleh mengusulkan mitra yang sama melebihi kapasitas bila semua YA.
    const tentativeUsedKg = new Map<string, number>();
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
        tentativeUsedKg,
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
      tentativeUsedKg.set(
        option.partner.id,
        (tentativeUsedKg.get(option.partner.id) ?? 0) + option.kg,
      );
      alerts.push({ alert, batch, option, backup, message });
    }
    return { alerts, scanned: batches.length, skipped };
  });
}
