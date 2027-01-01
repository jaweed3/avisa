import { subtotalKg } from "../../shared/money";
import { createHash } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { agentInitiativeEnabled, liveEnvNumber } from "../../config/env";
import { getDb } from "../../db/client";
import { findBatch } from "../../db/repo/batches";
import { logEvent } from "../../db/repo/events";
import { findOffers } from "../../db/repo/offers";
import { lockPartnerRows } from "../../db/repo/partners";
import { findPelelangUserId } from "../../db/repo/wa";
import { events, outbox, partnerRequests, user } from "../../db/schema";
import type { Executor } from "../../db/types";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import { enqueueNotification } from "../notifications/service";
import { formatKg, formatRupiah } from "../offers/messages";
import {
  DECISION_DIGEST_COOLDOWN_MINUTES,
  PendingDecisionDigestResult,
  listPendingDecisions,
  pendingDecisionsMessage,
} from "./pending-decision-describe";

async function lastDigestAt(exec: Executor, actorId: string): Promise<Date | null> {
  const [row] = await exec
    .select()
    .from(events)
    .where(
      and(eq(events.type, "initiative.pending_decisions_digest"), eq(events.entityId, actorId)),
    )
    .orderBy(desc(events.createdAt))
    .limit(1);
  return row?.createdAt ?? null;
}

/**
 * Satu ringkasan keputusan menggantung untuk LPI. Trigger hanya bila ada
 * keputusan melewati ambang jenisnya, isi ringkasan seluruh keputusan valid
 * supaya nomor balasan tidak bergeser. Diam tidak pernah menjadi izin.
 */
export async function sendPendingDecisionDigest(
  options: {
    now?: Date;
    enabled?: boolean;
    thresholdMinutes?: number;
    cooldownMinutes?: number;
    actorId?: string;
  } = {},
): Promise<PendingDecisionDigestResult> {
  const now = options.now ?? new Date();
  if (!agentInitiativeEnabled(options.enabled)) {
    return {
      sent: false,
      decisions: [],
      overdue: 0,
      message: null,
      dedupeKey: null,
      reason: "disabled",
    };
  }
  const cooldown =
    options.cooldownMinutes ??
    liveEnvNumber("PENDING_DECISION_DIGEST_COOLDOWN_MINUTES", DECISION_DIGEST_COOLDOWN_MINUTES);

  return getDb().transaction(async (tx) => {
    // Mutex digest harus jadi bacaan pertama transaksi. Kalau snapshot
    // repeatable-read terbentuk sebelum lock, tick kedua bisa membaca keadaan
    // sebelum tick pertama commit dan mengirim ringkasan dobel.
    await lockPartnerRows(tx);
    const actorId = options.actorId ?? (await findPelelangUserId(tx)) ?? "wa-pelelang";
    const [pelelang] = await tx.select({ id: user.id }).from(user).where(eq(user.id, actorId));
    if (pelelang) {
      await tx.execute(sql`SELECT id FROM user WHERE id = ${actorId} FOR UPDATE`);
    }

    const decisions = await listPendingDecisions(actorId, now, {
      exec: tx,
      ...(options.thresholdMinutes === undefined
        ? {}
        : { thresholdMinutes: options.thresholdMinutes }),
    });
    const overdue = decisions.filter((decision) => decision.overdue).length;
    if (decisions.length === 0) {
      return {
        sent: false,
        decisions,
        overdue,
        message: null,
        dedupeKey: null,
        reason: "none" as const,
      };
    }
    if (overdue === 0) {
      return {
        sent: false,
        decisions,
        overdue,
        message: null,
        dedupeKey: null,
        reason: "not_overdue" as const,
      };
    }
    const last = await lastDigestAt(tx, actorId);
    if (last && now.getTime() - last.getTime() < cooldown * 60_000) {
      return {
        sent: false,
        decisions,
        overdue,
        message: null,
        dedupeKey: null,
        reason: "cooldown" as const,
      };
    }

    const message = pendingDecisionsMessage(decisions, { digest: true });
    const signature = createHash("sha256")
      .update(decisions.map((decision) => decision.pending.id).join(":"))
      .digest("hex")
      .slice(0, 16);
    const bucket = Math.floor(now.getTime() / Math.max(1, cooldown) / 60_000);
    const dedupeKey = `pending-decisions:${actorId}:${bucket}:${signature}`;
    const [existing] = await tx
      .select({ id: outbox.id })
      .from(outbox)
      .where(eq(outbox.dedupeKey, dedupeKey));
    if (existing) {
      return {
        sent: false,
        decisions,
        overdue,
        message: null,
        dedupeKey,
        reason: "cooldown" as const,
      };
    }
    await enqueueNotification(tx, { partnerId: PELELANG_ID, text: message, dedupeKey });
    await logEvent(
      tx,
      "initiative.pending_decisions_digest",
      actorId,
      {
        trigger: "pending_decisions",
        dedupeKey,
        cooldownMinutes: cooldown,
        overdue,
        decisions: decisions.map((decision) => ({
          pendingId: decision.pending.id,
          kind: decision.kind,
          waitingMinutes: decision.waitingMinutes,
          thresholdMinutes: decision.thresholdMinutes,
          heldKg: decision.heldKg,
          atRiskKg: decision.atRiskKg,
          freshnessMinutes: decision.freshnessMinutes,
        })),
      },
      { actorRole: "system", actorId: "scheduler" },
    );
    return { sent: true, decisions, overdue, message, dedupeKey, reason: "sent" as const };
  });
}

export interface OwnDecisionStatus {
  kind: "nego" | "request" | "offer";
  species: string;
  grade: string;
  kg: number;
  pricePerKg: number;
  subtotal: number;
  waitingFor: "pelelang" | "mitra";
  message: string;
}

/** Status keputusan milik mitra sendiri, tanpa floor, rencana, atau mitra lain. */
export async function listOwnDecisionStatuses(
  partnerId: string,
  now: Date = new Date(),
): Promise<{ items: OwnDecisionStatus[]; message: string }> {
  const db = getDb();
  const items: OwnDecisionStatus[] = [];
  const offers = await findOffers(db, { partnerId });
  for (const offer of offers.filter(
    (row) => (row.status === "negotiating" || row.status === "sent") && row.deadlineAt > now,
  )) {
    const batch = await findBatch(db, offer.batchId);
    if (!batch) continue;
    const negotiating = offer.status === "negotiating";
    const kg = negotiating ? (offer.negotiatedKg ?? offer.kg) : offer.kg;
    const pricePerKg = negotiating
      ? (offer.negotiatedPricePerKg ?? offer.pricePerKg)
      : offer.pricePerKg;
    const subtotal = subtotalKg(kg, pricePerKg);
    items.push({
      kind: negotiating ? "nego" : "offer",
      species: batch.species,
      grade: batch.grade,
      kg,
      pricePerKg,
      subtotal,
      waitingFor: negotiating ? "pelelang" : "mitra",
      message: negotiating
        ? `Usulan nego ${batch.species} grade ${batch.grade} ${formatKg(kg)} di ` +
          `${formatRupiah(pricePerKg)}/kg, subtotal ${formatRupiah(subtotal)}, masih menunggu ` +
          "keputusan pelelang. Nanti saya kabari begitu ada jawaban ya."
        : `Penawaran ${batch.species} grade ${batch.grade} ${formatKg(kg)} di ` +
          `${formatRupiah(pricePerKg)}/kg, subtotal ${formatRupiah(subtotal)}, masih menunggu ` +
          "jawaban Bapak/Ibu. Balas YA, TOLAK, atau NEGO diikuti harga usulan ya.",
    });
  }

  const requests = await db
    .select()
    .from(partnerRequests)
    .where(and(eq(partnerRequests.partnerId, partnerId), eq(partnerRequests.status, "hold")));
  for (const request of requests.filter(
    (row) => row.holdExpiresAt !== null && row.holdExpiresAt > now,
  )) {
    items.push({
      kind: "request",
      species: request.species,
      grade: request.grade,
      kg: request.fulfilledKg,
      pricePerKg: request.pricePerKg,
      subtotal: request.subtotal,
      waitingFor: "pelelang",
      message:
        `Permintaan ${request.species} grade ${request.grade} ${formatKg(request.fulfilledKg)} ` +
        `di ${formatRupiah(request.pricePerKg)}/kg, subtotal ${formatRupiah(request.subtotal)}, ` +
        "jatahnya sudah saya tahan dan masih menunggu keputusan pelelang. Nanti saya kabari " +
        "begitu ada jawaban ya.",
    });
  }

  const message =
    items.length === 0
      ? "Pak/Bu, saat ini tidak ada nego atau permintaan Bapak/Ibu yang sedang menunggu keputusan."
      : items.map((item) => item.message).join("\n\n");
  return { items, message };
}
