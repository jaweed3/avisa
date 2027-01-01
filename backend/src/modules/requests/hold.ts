import { createHash } from "node:crypto";
import { getDb } from "../../db/client";
import {
  insertAllocation,
  insertAllocationLines,
  sumCommittedKgByBatch,
} from "../../db/repo/allocations";
import { findBatch, lockBatchRow } from "../../db/repo/batches";
import { findDeals } from "../../db/repo/deals";
import { logEvent } from "../../db/repo/events";
import { insertOffers, setOfferStatus } from "../../db/repo/offers";
import { findPartner, lockPartnerRows } from "../../db/repo/partners";
import {
  findActivePartnerRequest,
  findActivePartnerRequests,
  findExpiredDirectQuotes,
  findExpiredHeldRequests,
  findExpiredWaitlistPartialOffers,
  findPartnerRequestForUpdate,
  findPartnerWaitlistForUpdate,
  findRequestLines,
  replaceRequestLines,
  updatePartnerRequest,
  updatePartnerWaitlist,
  type PartnerRequestRecord,
} from "../../db/repo/requests";
import {
  cancelRequestDecidePendings,
  findPelelangUserId,
  upsertRequestDecidePending,
} from "../../db/repo/wa";
import type { Executor } from "../../db/types";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import type { AuditContext } from "../../shared/agent";
import { ConflictError, NotFoundError } from "../../shared/errors";
import { newId } from "../../shared/id";
import type { Grade, Partner } from "../../shared/schemas";
import { reserveStock } from "../deals/service";
import { enqueueNotification } from "../notifications/service";
import { formatKg, formatRupiah } from "../offers/messages";
import { remainingMinutes } from "../allocation/freshness";
import {
  EPSILON,
  REQUEST_HOLD_MINUTES,
  WAITLIST_OFFER_MINUTES,
  loadAvailability,
  selectLines,
  summarizeLines,
} from "./availability";

async function outstandingReceivable(exec: Executor, partnerId: string): Promise<number> {
  const deals = await findDeals(exec, partnerId);
  return deals
    .filter((deal) => deal.status === "locked" || deal.status === "settled")
    .reduce((sum, deal) => sum + Math.max(0, deal.receivable - deal.paidAmount), 0);
}

export interface HoldPartnerRequestResult {
  status: "hold" | "already_hold" | "insufficient" | "none";
  request: PartnerRequestRecord | null;
  message: string;
}

/** Pending keputusan pelelang + kabar mitra untuk satu tahanan permintaan. */
export async function enqueueHoldDecision(
  tx: Executor,
  held: PartnerRequestRecord,
  partner: Partner,
  now: Date,
  opts: { fromWaitlist?: boolean; mitraMessage?: string } = {},
): Promise<string> {
  const holdExpiresAt =
    held.holdExpiresAt ?? new Date(now.getTime() + REQUEST_HOLD_MINUTES * 60_000);
  const receivable = await outstandingReceivable(tx, held.partnerId);
  const summaryText =
    `Permintaan ${partner.name}: ${held.species} grade ${held.grade} ${formatKg(held.fulfilledKg)} ` +
    `di ${formatRupiah(held.pricePerKg)}/kg, subtotal ${formatRupiah(held.subtotal)}`;
  await upsertRequestDecidePending(tx, {
    actorId: (await findPelelangUserId(tx)) ?? "wa-pelelang",
    requestId: held.id,
    partnerId: held.partnerId,
    partnerName: partner.name,
    species: held.species,
    grade: held.grade,
    kg: held.fulfilledKg,
    pricePerKg: held.pricePerKg,
    subtotal: held.subtotal,
    summary: summaryText,
    expiresAt: holdExpiresAt,
    now,
  });
  const floorText = held.belowFloor
    ? ` Harga usulan ini di bawah kisaran yang biasa saya setujui sendiri, jadi belum saya jawab setuju.`
    : "";
  const receivableText =
    receivable > 0 ? ` Piutang mitra saat ini ${formatRupiah(receivable)}.` : "";
  const waitlistText = opts.fromWaitlist ? " Ini dari antrean tunggu mitra." : "";
  await enqueueNotification(tx, {
    partnerId: PELELANG_ID,
    text:
      `Untuk Bapak/Ibu pelelang: ${partner.name} meminta ${held.species} grade ${held.grade} ` +
      `${formatKg(held.fulfilledKg)} di ${formatRupiah(held.pricePerKg)}/kg, ` +
      `subtotalnya *${formatRupiah(held.subtotal)}*.${waitlistText}${floorText}${receivableText} ` +
      `Jatahnya saya tahan ${REQUEST_HOLD_MINUTES} menit. Balas YA kalau Bapak/Ibu setujui, atau TIDAK kalau belum bisa ya.`,
    dedupeKey: `request-decide:${held.id}`,
  });
  const mitraMessage =
    opts.mitraMessage ??
    `Siap Pak/Bu, ${held.species} grade ${held.grade} ${formatKg(held.fulfilledKg)} ` +
      `di ${formatRupiah(held.pricePerKg)}/kg sudah saya tahan ${REQUEST_HOLD_MINUTES} menit, ` +
      `subtotalnya *${formatRupiah(held.subtotal)}*. Saya tanyakan dulu ke pelelangnya ya, ` +
      "nanti saya kabari begitu ada keputusan.";
  await enqueueNotification(tx, {
    partnerId: held.partnerId,
    text: mitraMessage,
    dedupeKey: `request-hold-mitra:${held.id}`,
  });
  return mitraMessage;
}

export function stockSignature(
  lines: Array<{ batchId: string; kg: number; pricePerKg?: number }>,
): string {
  const raw = lines
    .map((line) => `${line.batchId}:${line.kg}:${line.pricePerKg ?? ""}`)
    .sort()
    .join("|");
  return createHash("sha256").update(raw).digest("hex").slice(0, 32);
}

/** Balasan AMBIL mitra: tahan stok dan kirim satu keputusan ke pelelang. */
export async function holdActivePartnerRequest(
  partnerId: string,
  now: Date = new Date(),
  ctx?: AuditContext,
): Promise<HoldPartnerRequestResult> {
  return getDb().transaction(async (tx) => {
    await lockPartnerRows(tx);
    const active = await findActivePartnerRequest(tx, partnerId, now);
    if (!active || active.fulfilledKg <= EPSILON) {
      return {
        status: "none" as const,
        request: null,
        message:
          "Maaf Pak/Bu, belum ada penawaran permintaan yang aktif untuk ditahan. " +
          "Sebutkan ikan dan kilonya ya, nanti saya carikan dulu.",
      };
    }
    const request = await findPartnerRequestForUpdate(tx, active.id);
    if (!request) throw new NotFoundError("Permintaan tidak ditemukan.", "REQUEST_NOT_FOUND");
    if (request.status === "hold") {
      return {
        status: "already_hold" as const,
        request,
        message:
          `Siap Pak/Bu, ${request.species} grade ${request.grade} ${formatKg(request.fulfilledKg)} ` +
          "sudah saya tahan dan sedang menunggu keputusan pelelang. Nanti saya kabari begitu ada jawaban ya.",
      };
    }
    if (request.quoteExpiresAt <= now) {
      await updatePartnerRequest(tx, request.id, { status: "expired", decidedAt: now }, now);
      return {
        status: "none" as const,
        request,
        message:
          "Maaf Pak/Bu, penawaran tadi sudah lewat waktunya. Sebutkan lagi ikan dan kilonya ya, saya cekkan yang terbaru.",
      };
    }

    // Tawaran sebagian dari antrean sudah menahan stoknya. AMBIL mitra
    // mengubahnya jadi tahanan menunggu keputusan pelelang, sisa antrean
    // tetap tercatat sampai deal sebagian ini diputuskan.
    if (request.source === "waitlist_partial") {
      const partner = await findPartner(tx, partnerId);
      if (!partner) throw new NotFoundError("Mitra tidak ditemukan.", "PARTNER_NOT_FOUND");
      const holdExpiresAt = new Date(now.getTime() + REQUEST_HOLD_MINUTES * 60_000);
      await updatePartnerRequest(tx, request.id, { status: "hold", holdExpiresAt }, now);
      const held: PartnerRequestRecord = {
        ...request,
        status: "hold",
        holdExpiresAt,
        updatedAt: now,
      };
      const mitraMessage = await enqueueHoldDecision(tx, held, partner, now, {
        fromWaitlist: true,
      });
      await logEvent(tx, "partner_request.hold", held.id, held, ctx);
      return { status: "hold" as const, request: held, message: mitraMessage };
    }

    const availability = await loadAvailability(tx, partnerId, now);
    const lines = selectLines(
      availability,
      request.species,
      request.grade as Grade,
      request.fulfilledKg,
      request.proposedPricePerKg ?? undefined,
      now,
    );
    const summary = summarizeLines(lines);
    if (summary.kg + EPSILON < request.fulfilledKg) {
      return {
        status: "insufficient" as const,
        request,
        message:
          `Maaf Pak/Bu, jatah ${request.species} grade ${request.grade} yang masih bisa saya tahan ` +
          `sekarang tinggal ${formatKg(summary.kg)}, jadi belum saya kunci supaya tidak dobel. ` +
          "Kalau mau jumlah itu, sebutkan lagi ya, saya buatkan penawaran barunya.",
      };
    }
    for (const line of lines) await lockBatchRow(tx, line.batch.id);
    const belowFloor =
      request.proposedPricePerKg !== null &&
      lines.some((line) => request.proposedPricePerKg! < line.floor);
    const holdExpiresAt = new Date(now.getTime() + REQUEST_HOLD_MINUTES * 60_000);
    await replaceRequestLines(
      tx,
      request.id,
      lines.map((line) => ({
        id: newId(),
        batchId: line.batch.id,
        kg: line.kg,
        pricePerKg: line.pricePerKg,
      })),
    );
    await updatePartnerRequest(
      tx,
      request.id,
      {
        status: "hold",
        fulfilledKg: summary.kg,
        pricePerKg: summary.pricePerKg,
        subtotal: summary.subtotal,
        belowFloor,
        holdExpiresAt,
      },
      now,
    );
    const held: PartnerRequestRecord = {
      ...request,
      status: "hold",
      fulfilledKg: summary.kg,
      pricePerKg: summary.pricePerKg,
      subtotal: summary.subtotal,
      belowFloor,
      holdExpiresAt,
      updatedAt: now,
    };
    const mitraMessage = await enqueueHoldDecision(tx, held, availability.partner, now);
    await logEvent(tx, "partner_request.hold", held.id, held, ctx);
    return { status: "hold" as const, request: held, message: mitraMessage };
  });
}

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
    await insertAllocation(tx, { id: allocationId, status: "approved" });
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

export interface CancelPartnerRequestResult {
  request: PartnerRequestRecord;
  message: string;
}

/** Batalkan quote/hold permintaan langsung milik mitra; stok lepas ke antrean berikutnya. */
export async function cancelPartnerRequest(
  partnerId: string,
  speciesRaw?: string,
  now: Date = new Date(),
  ctx?: AuditContext,
  opts: { dryRun?: boolean } = {},
): Promise<CancelPartnerRequestResult | null> {
  const active = await findActivePartnerRequests(getDb(), partnerId, now);
  const species = speciesRaw?.toLowerCase();
  const candidates = active.filter(
    (request) =>
      !species ||
      request.species.toLowerCase().includes(species) ||
      species.includes(request.species.toLowerCase()),
  );
  const candidate = candidates[0];
  if (!candidate) return null;
  if (opts.dryRun) {
    return {
      request: candidate,
      message: `Permintaan ${candidate.species} grade ${candidate.grade} ${formatKg(candidate.fulfilledKg)} aktif.`,
    };
  }
  return getDb().transaction(async (tx) => {
    await lockPartnerRows(tx);
    const request = await findPartnerRequestForUpdate(tx, candidate.id);
    if (!request || (request.status !== "quoted" && request.status !== "hold")) return null;
    const partner = await findPartner(tx, partnerId);
    const wasHold = request.status === "hold";
    await updatePartnerRequest(tx, request.id, { status: "cancelled", decidedAt: now }, now);
    await cancelRequestDecidePendings(tx, request.id, now);
    if (request.waitlistId) {
      const entry = await findPartnerWaitlistForUpdate(tx, request.waitlistId);
      if (entry && entry.status === "matched") {
        await updatePartnerWaitlist(
          tx,
          entry.id,
          { status: "cancelled", matchedRequestId: null, notBefore: null },
          now,
        );
      }
    }
    if (wasHold) {
      await enqueueNotification(tx, {
        partnerId: PELELANG_ID,
        text:
          `Untuk Bapak/Ibu pelelang: permintaan ${partner?.name ?? partnerId} ` +
          `${request.species} grade ${request.grade} ${formatKg(request.fulfilledKg)} ` +
          "dibatalkan mitranya, jadi tahanannya saya lepas ya. Tidak perlu keputusan lagi.",
        dedupeKey: `request-cancelled-pelelang:${request.id}`,
      });
    }
    await logEvent(tx, "partner_request.cancelled", request.id, { species: request.species }, ctx);
    return {
      request: { ...request, status: "cancelled" as const, decidedAt: now },
      message:
        `Baik Pak/Bu, permintaan ${request.species} grade ${request.grade} ` +
        `${formatKg(request.fulfilledKg)} sudah saya batalkan. ` +
        (wasHold
          ? "Tahanannya saya lepas dan saya carikan ke antrean berikutnya ya."
          : "Kalau nanti butuh lagi, kabari saya saja ya."),
    };
  });
}
