import { agentInitiativeEnabled, env, liveEnvNumber } from "../../config/env";
import { getDb } from "../../db/client";
import { findBatchesByIds } from "../../db/repo/batches";
import { findDeals } from "../../db/repo/deals";
import { logEvent } from "../../db/repo/events";
import { findPartners, lockPartnerRows } from "../../db/repo/partners";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import { enqueueNotification } from "../notifications/service";
import { formatRupiah } from "../offers/messages";
import { overdueDaysOf, outstandingOf } from "./aging";
import { paymentReminderPartnerMessage } from "./messages";

export interface PaymentReminderResult {
  sent: number;
  partners: number;
  totalOutstanding: number;
  reason: "sent" | "disabled" | "none";
}

/**
 * Pengingat pembayaran inisiatif. Ambang lewat tempo DEAL_OVERDUE_DAYS
 * (default 1 hari), cooldown PAYMENT_REMINDER_COOLDOWN_DAYS (default 3 hari).
 * Dedupe memuat total sisa, jadi pembayaran sebagian mengubah angka berikutnya
 * tanpa spam pada tick yang sama. AGENT_INITIATIVE=0 mematikan pengingat ini.
 */
export async function sendPaymentReminders(
  options: { now?: Date; enabled?: boolean; cooldownDays?: number } = {},
): Promise<PaymentReminderResult> {
  const now = options.now ?? new Date();
  if (!agentInitiativeEnabled(options.enabled)) {
    return { sent: 0, partners: 0, totalOutstanding: 0, reason: "disabled" };
  }
  const cooldownDays =
    options.cooldownDays ??
    liveEnvNumber("PAYMENT_REMINDER_COOLDOWN_DAYS", env.PAYMENT_REMINDER_COOLDOWN_DAYS);
  const bucket = Math.floor(now.getTime() / Math.max(1, cooldownDays) / 86_400_000);

  return getDb().transaction(async (tx) => {
    await lockPartnerRows(tx);
    const deals = await findDeals(tx);
    const overdue = deals.filter(
      (deal) => outstandingOf(deal) > 0 && overdueDaysOf(deal, now, env.DEAL_OVERDUE_DAYS) > 0,
    );
    if (overdue.length === 0) {
      return { sent: 0, partners: 0, totalOutstanding: 0, reason: "none" as const };
    }
    const partners = await findPartners(tx);
    const partnerById = new Map(partners.map((partner) => [partner.id, partner.name]));
    const batches = await findBatchesByIds(tx, [...new Set(overdue.map((deal) => deal.batchId))]);
    const batchById = new Map(batches.map((batch) => [batch.id, batch]));
    const byPartner = new Map<string, typeof overdue>();
    for (const deal of overdue) {
      const rows = byPartner.get(deal.partnerId) ?? [];
      rows.push(deal);
      byPartner.set(deal.partnerId, rows);
    }

    let totalOutstanding = 0;
    const summaries: string[] = [];
    for (const [partnerId, rows] of byPartner) {
      const sorted = [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      const total = sorted.reduce((sum, deal) => sum + outstandingOf(deal), 0);
      const maxOverdue = Math.max(
        ...sorted.map((deal) => overdueDaysOf(deal, now, env.DEAL_OVERDUE_DAYS)),
      );
      totalOutstanding += total;
      summaries.push(
        `${partnerById.get(partnerId) ?? "Mitra"} ${formatRupiah(total)} lewat tempo ${maxOverdue} hari`,
      );
      await enqueueNotification(tx, {
        partnerId,
        text: paymentReminderPartnerMessage({
          totalOutstanding: total,
          oldestSpecies: batchById.get(sorted[0]!.batchId)?.species ?? "ikan",
          overdueDays: maxOverdue,
        }),
        dedupeKey: `payment-reminder:${partnerId}:${bucket}:${total}`,
      });
      await logEvent(
        tx,
        "initiative.payment_reminder",
        partnerId,
        { totalOutstanding: total, overdueDays: maxOverdue, cooldownDays, bucket },
        { actorRole: "system", actorId: "scheduler" },
      );
    }
    await enqueueNotification(tx, {
      partnerId: PELELANG_ID,
      text:
        `Untuk Bapak/Ibu pelelang: pengingat pembayaran sudah saya kirim ke ${byPartner.size} mitra ` +
        `yang lewat tempo lebih dari ${env.DEAL_OVERDUE_DAYS} hari. Ringkasannya: ${summaries.join("; ")}. ` +
        `Totalnya ${formatRupiah(totalOutstanding)}.`,
      dedupeKey: `payment-reminder-pelelang:${bucket}:${totalOutstanding}:${byPartner.size}`,
    });
    return {
      sent: byPartner.size,
      partners: byPartner.size,
      totalOutstanding,
      reason: "sent" as const,
    };
  });
}
