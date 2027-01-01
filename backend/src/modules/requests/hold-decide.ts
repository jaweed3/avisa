import { getDb } from "../../db/client";
import {
  insertAllocation,
  insertAllocationLines,
  sumCommittedKgByBatch,
} from "../../db/repo/allocations";
import { findBatch, lockBatchRow } from "../../db/repo/batches";
import { logEvent } from "../../db/repo/events";
import { insertOffers, setOfferStatus } from "../../db/repo/offers";
import { findPartner, lockPartnerRows } from "../../db/repo/partners";
import {
  findExpiredDirectQuotes,
  findExpiredHeldRequests,
  findExpiredWaitlistPartialOffers,
  findPartnerRequestForUpdate,
  findPartnerWaitlistForUpdate,
  findRequestLines,
  updatePartnerRequest,
  updatePartnerWaitlist,
  type PartnerRequestRecord,
} from "../../db/repo/requests";
import { cancelRequestDecidePendings } from "../../db/repo/wa";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import type { AuditContext } from "../../shared/agent";
import { ConflictError, NotFoundError } from "../../shared/errors";
import { newId } from "../../shared/id";
import { reserveStock } from "../deals/service";
import { enqueueNotification } from "../notifications/service";
import { formatKg, formatRupiah } from "../offers/messages";
import { remainingMinutes } from "../allocation/freshness";
import { EPSILON, REQUEST_HOLD_MINUTES, WAITLIST_OFFER_MINUTES } from "./availability";

export interface DecidePartnerRequestResult {
  status: "approved" | "rejected";
  request: PartnerRequestRecord;
  subtotal: number;
  dealCount: number;
}

/** Keputusan pelelang atas tahanan permintaan mitra. */
export async function decidePartnerRequestInternal(
  requestId: string,
  decision: "accept" | "reject",
  now: Date = new Date(),
  ctx?: AuditContext,
): Promise<DecidePartnerRequestResult> {
  return decidePartnerRequestInTx(requestId, decision, now, ctx);
}

async function decidePartnerRequestInTx(
  requestId: string,
  decision: "accept" | "reject",
  now: Date,
  ctx?: AuditContext,
): Promise<DecidePartnerRequestResult> {
  return getDb().transaction(async (tx) => {
    await lockPartnerRows(tx);
    const request = await findPartnerRequestForUpdate(tx, requestId);
    if (!request) throw new NotFoundError("Permintaan tidak ditemukan.", "REQUEST_NOT_FOUND");
    if (request.status !== "hold" || !request.holdExpiresAt || request.holdExpiresAt <= now) {
      throw new ConflictError(
        "Permintaan itu sudah tidak menunggu keputusan lagi.",
        "INVALID_STATE_TRANSITION",
      );
    }
    const partner = await findPartner(tx, request.partnerId);
    const partnerName = partner?.name ?? request.partnerId;
    if (decision === "reject") {
      await updatePartnerRequest(tx, request.id, { status: "rejected", decidedAt: now }, now);
      await cancelRequestDecidePendings(tx, request.id, now);
      if (request.waitlistId) {
        const entry = await findPartnerWaitlistForUpdate(tx, request.waitlistId);
        if (entry && entry.status === "matched") {
          await updatePartnerWaitlist(
            tx,
            entry.id,
            { status: "waiting" as const, matchedRequestId: null },
            now,
          );
        }
      }
      await enqueueNotification(tx, {
        partnerId: request.partnerId,
        text:
          `Maaf Pak/Bu, permintaan ${request.species} grade ${request.grade} ` +
          `${formatKg(request.fulfilledKg)} tadi belum bisa kami penuhi. ` +
          (request.waitlistId
            ? "Antrean Bapak/Ibu tetap saya catat, saya kabari lagi kalau ada tangkapan berikutnya yang cocok ya."
            : "Terima kasih sudah mengabari, semoga tangkapan berikutnya lebih cocok ya."),
        dedupeKey: `request-reject-mitra:${request.id}`,
      });
      await logEvent(tx, "partner_request.rejected", request.id, { partnerName }, ctx);
      return {
        status: "rejected" as const,
        request: { ...request, status: "rejected", decidedAt: now },
        subtotal: request.subtotal,
        dealCount: 0,
      };
    }

    const lines = await findRequestLines(tx, request.id);
    if (lines.length === 0) {
      throw new ConflictError("Permintaan tidak punya baris stok.", "INVALID_STATE_TRANSITION");
    }
    const committed = await sumCommittedKgByBatch(
      tx,
      lines.map((line) => line.batchId),
    );
    for (const line of lines) {
      await lockBatchRow(tx, line.batchId);
      const batch = await findBatch(tx, line.batchId);
      const otherCommitted = (committed.get(line.batchId) ?? 0) - line.kg;
      if (
        !batch ||
        batch.grade !== request.grade ||
        batch.status === "expired" ||
        batch.status === "draft" ||
        remainingMinutes(batch, now) <= 0 ||
        (batch.boundPartnerId !== null && batch.boundPartnerId !== request.partnerId) ||
        !partner?.grades.includes(batch.grade) ||
        otherCommitted + line.kg > batch.kg + EPSILON
      ) {
        throw new ConflictError("Stok permintaan sudah berubah.", "INSUFFICIENT_STOCK");
      }
    }
    const allocationId = newId();
    await insertAllocation(tx, { id: allocationId, status: "approved", approvedAt: now });
    await insertAllocationLines(
      tx,
      lines.map((line) => ({
        id: newId(),
        allocationId,
        batchId: line.batchId,
        partnerId: request.partnerId,
        kg: line.kg,
        pricePerKg: line.pricePerKg,
        yesterdayPrice: partner?.yesterdayPrice ?? line.pricePerKg,
        tengkulakPrice: partner?.tengkulakPrice ?? 0,
        reason: `Permintaan mitra ${partnerName} lewat WhatsApp, disetujui pelelang.`,
      })),
    );
    let dealCount = 0;
    for (const line of lines) {
      const offer = {
        id: newId(),
        allocationId,
        batchId: line.batchId,
        partnerId: request.partnerId,
        kg: line.kg,
        pricePerKg: line.pricePerKg,
        negotiatedPricePerKg: line.pricePerKg,
        negotiatedKg: line.kg,
        redistributedOfferId: null,
        status: "negotiating" as const,
        deadlineAt: request.holdExpiresAt,
        createdAt: now,
      };
      await insertOffers(tx, [offer]);
      const deal = await reserveStock(tx, { offer, kg: line.kg, pricePerKg: line.pricePerKg });
      await setOfferStatus(tx, offer.id, "accepted");
      await logEvent(tx, "deal.locked", deal.id, deal, ctx);
      dealCount += 1;
    }
    await updatePartnerRequest(tx, request.id, { status: "approved", decidedAt: now }, now);
    await cancelRequestDecidePendings(tx, request.id, now);
    let waitlistRemainingKg = 0;
    if (request.waitlistId) {
      const entry = await findPartnerWaitlistForUpdate(tx, request.waitlistId);
      if (entry && entry.status === "matched") {
        waitlistRemainingKg = Math.max(0, entry.remainingKg - request.fulfilledKg);
        await updatePartnerWaitlist(
          tx,
          entry.id,
          {
            remainingKg: waitlistRemainingKg,
            status: waitlistRemainingKg <= EPSILON ? "fulfilled" : "waiting",
            matchedRequestId: null,
            lastStockSignature: waitlistRemainingKg <= EPSILON ? entry.lastStockSignature : null,
            notBefore: null,
          },
          now,
        );
      }
    }
    const opening = request.belowFloor
      ? "Alhamdulillah Pak/Bu, pelelangnya setuju sama harga yang Bapak/Ibu usulkan."
      : "Alhamdulillah Pak/Bu, pelelangnya setuju sama permintaannya.";
    await enqueueNotification(tx, {
      partnerId: request.partnerId,
      text:
        `${opening} Jadi ${request.species} grade ${request.grade} ${formatKg(request.fulfilledKg)} ` +
        `x *${formatRupiah(request.pricePerKg)}/kg*, subtotalnya *${formatRupiah(request.subtotal)}*. ` +
        "Sudah saya catat ya, nanti pelelang akan mengabari soal pengambilan dan pembayarannya." +
        (waitlistRemainingKg > EPSILON
          ? ` Sisa antrean ${formatKg(waitlistRemainingKg)} tetap saya carikan ya.`
          : ""),
      dedupeKey: `request-approved-mitra:${request.id}`,
    });
    await logEvent(tx, "partner_request.approved", request.id, { partnerName, dealCount }, ctx);
    return {
      status: "approved" as const,
      request: { ...request, status: "approved", decidedAt: now },
      subtotal: request.subtotal,
      dealCount,
    };
  });
}

/**
 * Lepas tahanan yang lewat 15 menit tanpa keputusan pelelang dan tawaran
 * sebagian antrean yang tidak dijawab mitra. Stoknya langsung dicarikan ke
 * antrean berikutnya.
 */
export async function expirePartnerRequestsInternal(now: Date = new Date()): Promise<string[]> {
  const stale = [
    ...(await findExpiredHeldRequests(getDb(), now)),
    ...(await findExpiredWaitlistPartialOffers(getDb(), now)),
    ...(await findExpiredDirectQuotes(getDb(), now)),
  ];
  const expired: string[] = [];
  for (const candidate of stale) {
    const didExpire = await getDb().transaction(async (tx) => {
      await lockPartnerRows(tx);
      const request = await findPartnerRequestForUpdate(tx, candidate.id);
      const partialOffer =
        request?.status === "quoted" &&
        request.source === "waitlist_partial" &&
        request.quoteExpiresAt <= now;
      const holdExpired =
        request?.status === "hold" &&
        request.holdExpiresAt !== null &&
        request.holdExpiresAt <= now;
      const directQuoteExpired =
        request?.status === "quoted" &&
        request.source === "direct" &&
        request.quoteExpiresAt <= now;
      if (!request || (!partialOffer && !holdExpired && !directQuoteExpired)) return false;
      const partner = await findPartner(tx, request.partnerId);
      await updatePartnerRequest(tx, request.id, { status: "expired", decidedAt: now }, now);
      await cancelRequestDecidePendings(tx, request.id, now);
      if (request.waitlistId) {
        const entry = await findPartnerWaitlistForUpdate(tx, request.waitlistId);
        if (entry && entry.status === "matched") {
          await updatePartnerWaitlist(
            tx,
            entry.id,
            { status: "waiting" as const, matchedRequestId: null },
            now,
          );
        }
      }
      if (!directQuoteExpired)
        await enqueueNotification(tx, {
          partnerId: request.partnerId,
          text: partialOffer
            ? `Maaf Pak/Bu, tawaran sebagian ${request.species} grade ${request.grade} ` +
              `${formatKg(request.fulfilledKg)} tadi sudah lewat ${WAITLIST_OFFER_MINUTES} menit ` +
              "tanpa jawaban, jadi saya lepas dulu ya. Antrean Bapak/Ibu tetap saya carikan, " +
              "saya kabari lagi kalau ada stok berikutnya yang cocok."
            : `Maaf Pak/Bu, tahanan ${request.species} grade ${request.grade} ` +
              `${formatKg(request.fulfilledKg)} tadi sudah lewat ${REQUEST_HOLD_MINUTES} menit ` +
              "tanpa keputusan, jadi saya lepas dulu ya. " +
              (request.waitlistId
                ? "Antrean Bapak/Ibu tetap saya catat, saya kabari kalau ada tangkapan berikutnya yang cocok ya."
                : "Kalau masih butuh, sebutkan lagi saja, saya cekkan yang terbaru."),
          dedupeKey: `request-expired-mitra:${request.id}`,
        });
      if (!partialOffer && !directQuoteExpired) {
        await enqueueNotification(tx, {
          partnerId: PELELANG_ID,
          text:
            `Untuk Bapak/Ibu pelelang: permintaan ${partner?.name ?? request.partnerId} ` +
            `${request.species} grade ${request.grade} ${formatKg(request.fulfilledKg)} ` +
            `sudah lewat ${REQUEST_HOLD_MINUTES} menit tanpa keputusan, tahanannya saya lepas ya.`,
          dedupeKey: `request-expired-pelelang:${request.id}`,
        });
      }
      await logEvent(
        tx,
        "partner_request.expired",
        request.id,
        {},
        { actorRole: "system", actorId: "scheduler" },
      );
      return true;
    });
    if (didExpire) expired.push(candidate.id);
  }
  return expired;
}
