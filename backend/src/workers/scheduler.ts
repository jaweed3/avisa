import { getDb } from "../db/client";
import { deleteTraceOlderThan } from "../db/repo/agent";
import { findBatch } from "../db/repo/batches";
import { findOffersDueSoon } from "../db/repo/offers";
import {
  approveStaleAllocations,
  AUTO_APPROVE_MINUTES_DEFAULT,
} from "../modules/allocation/service";
import { reminderMessage } from "../modules/offers/messages";
import { expireOffers } from "../modules/offers/service";
import { flushOutbox } from "../modules/notifications/service";
import { enqueueNotification } from "../modules/notifications/service";
import type { TextSender } from "../infra/whatsapp/transport";

export interface SchedulerOptions {
  /** Kalau ada, outbox ikut dikirim tiap putaran. Tanpa sender, outbox cuma ditulis. */
  sender?: TextSender;
  reminderMinutes?: number;
  /** Batas diam pelelang sebelum draft di-approve otomatis; 0 = aturan cadangan mati. */
  autoApproveMinutes?: number;
  /** Retensi jejak agent (hari); 0 = tidak dibersihkan. */
  traceRetentionDays?: number;
  intervalMs?: number;
  /** Waktu acuan; default sekarang. Dipakai test supaya deterministik. */
  now?: Date;
}

export interface SchedulerTickResult {
  expired: number;
  redistributed: number;
  reminders: number;
  autoApproved: number;
  tracePurged: number;
  sent: number;
  failed: number;
}

function envNumber(name: string, fallback: number): number {
  const value = Number(process.env[name] ?? fallback);
  return Number.isFinite(value) ? value : fallback;
}

/** Jendela pengingat sebelum deadline, default 15 menit (WA_REMINDER_MINUTES). */
export function reminderWindowMs(minutes?: number): number {
  const resolved = minutes ?? envNumber("WA_REMINDER_MINUTES", 15);
  return Math.max(1, resolved) * 60_000;
}

/**
 * Satu putaran scheduler: kedaluwarsakan penawaran lewat deadline, kirim pengingat
 * untuk yang hampir habis waktunya (sekali saja lewat dedupe_key), lalu kirim outbox.
 */
export async function runSchedulerTick(
  options: SchedulerOptions = {},
): Promise<SchedulerTickResult> {
  const db = getDb();
  const now = options.now ?? new Date();
  const expired = await expireOffers(now);

  // Aturan cadangan saat pelelang diam: draft yang lewat batas waktu disetujui
  // otomatis supaya ikan tidak menunggu sampai turun mutu.
  const auto = await approveStaleAllocations({
    now,
    minutes:
      options.autoApproveMinutes ??
      envNumber("ALLOCATION_AUTO_APPROVE_MINUTES", AUTO_APPROVE_MINUTES_DEFAULT),
  });

  const due = await findOffersDueSoon(db, now, reminderWindowMs(options.reminderMinutes));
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

  const retentionDays = options.traceRetentionDays ?? envNumber("AGENT_TRACE_RETENTION_DAYS", 30);
  const tracePurged =
    retentionDays > 0
      ? await deleteTraceOlderThan(db, new Date(now.getTime() - retentionDays * 24 * 60 * 60_000))
      : 0;

  const flush = options.sender
    ? await flushOutbox(options.sender)
    : { sent: 0, failed: 0, pending: 0 };

  return {
    expired: expired.length,
    redistributed: expired.filter((item) => item.redistributed).length,
    reminders: due.length,
    autoApproved: auto.approved.length,
    tracePurged,
    ...flush,
  };
}

/** Jalankan tick berkala. Default interval 15 detik (SCHEDULER_INTERVAL_MS). */
export function startScheduler(options: SchedulerOptions = {}): { stop(): void } {
  const intervalMs = options.intervalMs ?? envNumber("SCHEDULER_INTERVAL_MS", 15_000);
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
