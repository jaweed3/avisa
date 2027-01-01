import { getDb } from "../db/client";
import { deleteTraceOlderThan } from "../db/repo/agent";
import { findBatch } from "../db/repo/batches";
import { findOffersDueSoon } from "../db/repo/offers";
import {
  approveStaleAllocations,
  autoDowngradeStaleBatches,
  AUTO_APPROVE_MINUTES_DEFAULT,
} from "../modules/allocation/service";
import { releaseExpiredDealHolds, sendPaymentReminders } from "../modules/deals/service";
import { reminderMessage } from "../modules/offers/messages";
import { expireOffers } from "../modules/offers/service";
import {
  expirePartnerRequests,
  expirePartnerWaitlist,
  matchPartnerWaitlist,
} from "../modules/requests/service";
import {
  scanCriticalBatches,
  type CriticalBatchScanResult,
} from "../modules/initiative/critical-batch";
import { sendPendingDecisionDigest } from "../modules/wa/pending-decisions";
import { flushOutbox } from "../modules/notifications/service";
import { enqueueNotification } from "../modules/notifications/service";
import type { TextSender } from "../infra/whatsapp/transport";
import { liveEnvNumber } from "../config/env";

export interface SchedulerOptions {
  /** Kalau ada, outbox ikut dikirim tiap putaran. Tanpa sender, outbox cuma ditulis. */
  sender?: TextSender;
  reminderMinutes?: number;
  /** Batas diam pelelang sebelum draft di-approve otomatis; 0 = aturan cadangan mati. */
  autoApproveMinutes?: number;
  /** Deteksi mutu jatuh otomatis (grade A -> B); default ikut env AUTO_DOWNGRADE_ENABLED. */
  autoDowngradeEnabled?: boolean;
  /** Batas waktu reservasi deal terkunci (menit); 0 = tanpa batas waktu. */
  dealHoldTimeoutMinutes?: number;
  /** Retensi jejak agent (hari); 0 = tidak dibersihkan. */
  traceRetentionDays?: number;
  /** Kill switch trigger batch kritis; default ikut env AGENT_INITIATIVE. */
  initiativeEnabled?: boolean;
  /** Override ambang tunggu ringkasan keputusan; default per jenis keputusan. */
  pendingDecisionThresholdMinutes?: number;
  /** Cooldown ringkasan keputusan menggantung; default 30 menit. */
  pendingDecisionCooldownMinutes?: number;
  intervalMs?: number;
  /** Waktu acuan; default sekarang. Dipakai test supaya deterministik. */
  now?: Date;
}

export interface SchedulerTickResult {
  expired: number;
  requestsExpired: number;
  waitlistExpired: number;
  waitlistMatched: number;
  redistributed: number;
  reminders: number;
  autoApproved: number;
  /** Batch yang turun grade otomatis karena kesegarannya habis. */
  downgraded: number;
  /** Deal terkunci yang reservasinya dilepas otomatis. */
  holdReleased: number;
  /** Reservasi lewat batas waktu tapi sudah ada pembayaran: butuh keputusan pelelang. */
  holdsNeedingDecision: number;
  tracePurged: number;
  /** Alert batch kritis baru yang dikirim ke pelelang pada putaran ini. */
  criticalAlerts: number;
  /** Ringkasan keputusan menggantung terkirim pada putaran ini, 0 atau 1. */
  pendingDecisionDigests: number;
  /** Keputusan yang sudah melewati ambang tunggu saat ringkasan diperiksa. */
  pendingDecisionsOverdue: number;
  /** Mitra yang dikirimi pengingat pembayaran lewat tempo pada putaran ini. */
  paymentReminders: number;
  sent: number;
  failed: number;
}

/** Jendela pengingat sebelum deadline, default 15 menit (WA_REMINDER_MINUTES). */
export function reminderWindowMs(minutes?: number): number {
  const resolved = minutes ?? liveEnvNumber("WA_REMINDER_MINUTES", 15);
  return Math.max(1, resolved) * 60_000;
}

/**
 * Satu putaran scheduler: kedaluwarsakan penawaran lewat deadline, kirim pengingat
 * untuk yang hampir habis waktunya (sekali saja lewat dedupe_key), lalu kirim outbox.
 */
async function runStep<T>(name: string, fallback: T, step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (error) {
    console.error(
      `Scheduler langkah ${name} gagal: ${error instanceof Error ? error.message : String(error)}`,
    );
    return fallback;
  }
}

export async function runSchedulerTick(
  options: SchedulerOptions = {},
): Promise<SchedulerTickResult> {
  const db = getDb();
  const now = options.now ?? new Date();
  const waitlistExpired = await runStep("expire-waitlist", [] as string[], () =>
    expirePartnerWaitlist(now),
  );
  const requestsExpired = await runStep("expire-requests", [] as string[], () =>
    expirePartnerRequests(now),
  );
  const expired = await runStep(
    "expire-offers",
    [] as Awaited<ReturnType<typeof expireOffers>>,
    () => expireOffers(now),
  );
  // Jaring pengaman antrean: stok yang bebas lewat jalan lain tetap dicarikan.
  const waitlistMatched = await runStep("match-waitlist", [] as string[], () =>
    matchPartnerWaitlist(now),
  );

  // Aturan cadangan saat pelelang diam: draft yang lewat batas waktu disetujui
  // otomatis supaya ikan tidak menunggu sampai turun mutu.
  const auto = await runStep("auto-approve", { approved: [] as string[], skipped: [] }, () =>
    approveStaleAllocations({
      now,
      minutes:
        options.autoApproveMinutes ??
        liveEnvNumber("ALLOCATION_AUTO_APPROVE_MINUTES", AUTO_APPROVE_MINUTES_DEFAULT),
    }),
  );

  // Reservasi stok deal juga punya batas waktu: kalau mitra diam setelah accept,
  // stok tidak boleh terkunci selamanya.
  const holds = await runStep(
    "release-deal-holds",
    { released: [] as string[], needsDecision: [] as string[], skipped: [] },
    () =>
      releaseExpiredDealHolds({
        now,
        ...(options.dealHoldTimeoutMinutes === undefined
          ? {}
          : { timeoutMinutes: options.dealHoldTimeoutMinutes }),
      }),
  );

  // Deteksi mutu jatuh: batch grade A yang kesegarannya habis turun ke B dan
  // jatahnya dialihkan ke pengolah, tanpa menunggu manusia memencet tombol.
  const downgrade = await runStep(
    "auto-downgrade",
    { downgraded: [] as string[], skipped: [] },
    () =>
      autoDowngradeStaleBatches({
        now,
        ...(options.autoDowngradeEnabled === undefined
          ? {}
          : { enabled: options.autoDowngradeEnabled }),
      }),
  );

  // Inisiatif batch kritis: deteksi deterministik, LPI yang memutuskan.
  const critical = await runStep(
    "critical-batch",
    { alerts: [], scanned: 0, skipped: 0 } satisfies CriticalBatchScanResult,
    () =>
      scanCriticalBatches({
        now,
        ...(options.initiativeEnabled === undefined ? {} : { enabled: options.initiativeEnabled }),
      }),
  );

  // Ringkasan keputusan LPI yang menggantung. Kill switch inisiatif hanya
  // mematikan digest ini dan batch kritis, pengingat offer deterministik di
  // bawah tetap jalan.
  const digest = await runStep(
    "pending-decision-digest",
    {
      sent: false,
      decisions: [],
      overdue: 0,
      message: null,
      dedupeKey: null,
      reason: "none" as const,
    },
    () =>
      sendPendingDecisionDigest({
        now,
        ...(options.initiativeEnabled === undefined ? {} : { enabled: options.initiativeEnabled }),
        ...(options.pendingDecisionThresholdMinutes === undefined
          ? {}
          : { thresholdMinutes: options.pendingDecisionThresholdMinutes }),
        ...(options.pendingDecisionCooldownMinutes === undefined
          ? {}
          : { cooldownMinutes: options.pendingDecisionCooldownMinutes }),
      }),
  );

  const paymentReminders = await runStep(
    "payment-reminders",
    { sent: 0, partners: 0, totalOutstanding: 0, reason: "none" as const },
    () =>
      sendPaymentReminders({
        now,
        ...(options.initiativeEnabled === undefined ? {} : { enabled: options.initiativeEnabled }),
      }),
  );

  const due = await runStep(
    "offer-reminders",
    [] as Awaited<ReturnType<typeof findOffersDueSoon>>,
    () => findOffersDueSoon(db, now, reminderWindowMs(options.reminderMinutes)),
  );
  await runStep("enqueue-offer-reminders", undefined, async () => {
    for (const offer of due) {
      const batch = await findBatch(db, offer.batchId);
      await enqueueNotification(db, {
        partnerId: offer.partnerId,
        text: reminderMessage({
          offerId: offer.id,
          species: batch?.species,
          grade: batch?.grade,
          kg: offer.kg,
          pricePerKg: offer.pricePerKg,
          deadlineAt: offer.deadlineAt,
        }),
        dedupeKey: `remind:${offer.id}`,
      });
    }
  });
  const retentionDays =
    options.traceRetentionDays ?? liveEnvNumber("AGENT_TRACE_RETENTION_DAYS", 30);
  const tracePurged =
    retentionDays > 0
      ? await runStep("trace-purge", 0, () =>
          deleteTraceOlderThan(db, new Date(now.getTime() - retentionDays * 24 * 60 * 60_000)),
        )
      : 0;

  const flush = options.sender
    ? await runStep("flush-outbox", { sent: 0, failed: 0, pending: 0 }, () =>
        flushOutbox(options.sender!),
      )
    : { sent: 0, failed: 0, pending: 0 };

  return {
    expired: expired.length,
    requestsExpired: requestsExpired.length,
    waitlistExpired: waitlistExpired.length,
    waitlistMatched: waitlistMatched.length,
    redistributed: expired.filter((item) => item.redistributed).length,
    reminders: due.length,
    autoApproved: auto.approved.length,
    downgraded: downgrade.downgraded.length,
    holdReleased: holds.released.length,
    holdsNeedingDecision: holds.needsDecision.length,
    tracePurged,
    criticalAlerts: critical.alerts.length,
    pendingDecisionDigests: digest.sent ? 1 : 0,
    pendingDecisionsOverdue: digest.overdue,
    paymentReminders: paymentReminders.sent,
    ...flush,
  };
}

/** Jalankan tick berkala. Default interval 15 detik (SCHEDULER_INTERVAL_MS). */
export function startScheduler(options: SchedulerOptions = {}): { stop(): void } {
  const intervalMs = options.intervalMs ?? liveEnvNumber("SCHEDULER_INTERVAL_MS", 15_000);
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void runSchedulerTick(options)
      .catch((error) => {
        console.error(`Scheduler gagal: ${error instanceof Error ? error.message : String(error)}`);
      })
      .finally(() => {
        running = false;
      });
  }, intervalMs);
  return { stop: () => clearInterval(timer) };
}
