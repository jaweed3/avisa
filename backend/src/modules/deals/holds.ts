import { env } from "../../config/env";
import { getDb } from "../../db/client";
import {
  findDealForUpdate,
  findLockedDealsCreatedBefore,
  markDealCancelled,
} from "../../db/repo/deals";
import { logEvent } from "../../db/repo/events";
import { findPartner } from "../../db/repo/partners";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import { ConflictError, ValidationError } from "../../shared/errors";
import { enqueueNotification } from "../notifications/service";
import { dealHoldExpiredMessage, dealHoldNeedsDecisionMessage } from "../offers/messages";
import { dealCancelledPartnerMessage } from "./lifecycle";

export const MAX_DEAL_HOLD_RELEASE_PER_TICK = 5;

export interface DealHoldReleaseOptions {
  now?: Date;
  /** Batas waktu reservasi (menit); 0 = tanpa batas waktu, tidak melepas apa pun. */
  timeoutMinutes?: number;
  maxPerTick?: number;
}

export interface DealHoldReleaseResult {
  /** Deal yang dilepas otomatis karena lewat batas waktu tanpa pembayaran. */
  released: string[];
  /** Deal yang lewat batas waktu tetapi sudah menerima pembayaran: butuh keputusan pelelang. */
  needsDecision: string[];
  skipped: Array<{ dealId: string; reason: string }>;
}

/**
 * Reservasi stok deal punya batas waktu, sama seperti penawaran punya deadline.
 * Deal terkunci yang lewat batas waktu tanpa pembayaran dilepas otomatis supaya
 * stok tidak menganggur selamanya kalau mitra diam setelah accept. Deal yang
 * sudah menerima pembayaran tidak pernah dibatalkan mesin: pelelang yang putuskan.
 */
export async function releaseExpiredDealHolds(
  options: DealHoldReleaseOptions = {},
): Promise<DealHoldReleaseResult> {
  const result: DealHoldReleaseResult = { released: [], needsDecision: [], skipped: [] };
  const timeoutMinutes = options.timeoutMinutes ?? env.DEAL_HOLD_TIMEOUT_MINUTES;
  if (timeoutMinutes <= 0) return result;

  const now = options.now ?? new Date();
  const maxPerTick = options.maxPerTick ?? MAX_DEAL_HOLD_RELEASE_PER_TICK;
  const cutoff = new Date(now.getTime() - timeoutMinutes * 60_000);
  const candidates = await findLockedDealsCreatedBefore(getDb(), cutoff);
  let processed = 0;

  for (const candidate of candidates) {
    if (processed >= maxPerTick) {
      result.skipped.push({
        dealId: candidate.id,
        reason: "batas pelepasan reservasi per putaran tercapai",
      });
      continue;
    }
    processed += 1;
    try {
      const outcome = await getDb().transaction(async (tx) => {
        // Kunci baris deal lalu baca ulang: dua scheduler tidak bisa melepas
        // deal yang sama dua kali.
        const deal = await findDealForUpdate(tx, candidate.id);
        if (!deal) return { kind: "skipped" as const, reason: "deal tidak ditemukan" };
        if (deal.status !== "locked") {
          return { kind: "skipped" as const, reason: `deal berstatus ${deal.status}` };
        }
        const partner = await findPartner(tx, deal.partnerId);
        const partnerName = partner?.name ?? deal.partnerId;
        if (deal.paidAmount > 0) {
          await logEvent(
            tx,
            "deal.hold_needs_decision",
            deal.id,
            { timeoutMinutes },
            {
              actorRole: "system",
              actorId: "scheduler",
            },
          );
          await enqueueNotification(tx, {
            partnerId: PELELANG_ID,
            text: dealHoldNeedsDecisionMessage({
              partnerName,
              kg: deal.kg,
              receivable: deal.receivable,
              paidAmount: deal.paidAmount,
              timeoutMinutes,
            }),
            dedupeKey: `deal-hold-decision:${deal.id}`,
          });
          return { kind: "needsDecision" as const };
        }
        const reason = "batas waktu reservasi deal habis";
        await markDealCancelled(tx, deal.id);
        await logEvent(
          tx,
          "deal.hold_expired",
          deal.id,
          { timeoutMinutes },
          {
            actorRole: "system",
            actorId: "scheduler",
          },
        );
        await enqueueNotification(tx, {
          partnerId: deal.partnerId,
          text: dealCancelledPartnerMessage(deal, reason),
          dedupeKey: `deal-cancel:${deal.id}`,
        });
        await enqueueNotification(tx, {
          partnerId: PELELANG_ID,
          text: dealHoldExpiredMessage({
            partnerName,
            kg: deal.kg,
            receivable: deal.receivable,
            timeoutMinutes,
          }),
          dedupeKey: `deal-hold-expired:${deal.id}`,
        });
        return { kind: "released" as const };
      });
      if (outcome.kind === "released") result.released.push(candidate.id);
      else if (outcome.kind === "needsDecision") result.needsDecision.push(candidate.id);
      else result.skipped.push({ dealId: candidate.id, reason: outcome.reason });
    } catch (error) {
      if (!(error instanceof ConflictError) && !(error instanceof ValidationError)) throw error;
      result.skipped.push({ dealId: candidate.id, reason: error.message });
    }
  }
  return result;
}
