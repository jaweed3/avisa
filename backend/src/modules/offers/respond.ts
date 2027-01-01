import { subtotalKg } from "../../shared/money";
import { getDb } from "../../db/client";
import { syncAllocationCompletion } from "../../db/repo/allocations";
import { findBatch } from "../../db/repo/batches";
import { logEvent } from "../../db/repo/events";
import type { OfferRecord } from "../../db/repo/mappers";
import type { AuditContext } from "../../shared/agent";
import {
  findOffer,
  findOfferForUpdate,
  markOfferNegotiating,
  setOfferStatus,
} from "../../db/repo/offers";
import { findPartner, findPartnerPhone } from "../../db/repo/partners";
import {
  cancelOfferDecidePendings,
  findPelelangUserId,
  upsertOfferDecidePending,
} from "../../db/repo/wa";
import { enqueueNotification } from "../notifications/service";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import { isPelelangPhoneDb } from "../wa/pelelang-phones";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../shared/errors";
import type { RespondInput } from "../../shared/schemas";
import { negoFloor } from "../allocation/allocate";
import { reserveStock } from "../deals/service";
import {
  dealLockedMessage,
  dealMessage,
  escalationMessage,
  negoAcceptedDealMessage,
  negoApprovedDealMessage,
  negoDecisionRejectedMessage,
  formatKg,
  formatRupiah,
} from "./messages";
import type { OfferOutcome } from "./outcome";
import { matchPartnerWaitlist } from "../requests/service";
import { findRequestLines } from "../../db/repo/requests";
import { redistributeInTx } from "./redistribute";
import { assertTransition } from "./state";

function assertOfferOpen(offer: OfferRecord, now: Date = new Date()): void {
  if (offer.deadlineAt <= now) {
    throw new ConflictError("Penawaran sudah lewat batas waktu.", "OFFER_EXPIRED");
  }
}

async function acceptOffer(
  offer: OfferRecord,
  kg: number,
  pricePerKg: number,
  via: "accept" | "negotiate" | "pelelang",
  ctx?: AuditContext,
  opts: { notifyPelelang?: boolean } = {},
): Promise<OfferOutcome> {
  const deal = await getDb().transaction(async (tx) => {
    const fresh = await findOfferForUpdate(tx, offer.id);
    if (!fresh) throw new NotFoundError("Penawaran tidak ditemukan.", "OFFER_NOT_FOUND");
    assertOfferOpen(fresh);
    assertTransition(fresh.status, "accepted");
    const created = await reserveStock(tx, { offer: fresh, kg, pricePerKg });
    await setOfferStatus(tx, offer.id, "accepted");
    await logEvent(tx, "deal.locked", created.id, created, ctx);
    await enqueueNotification(tx, {
      partnerId: offer.partnerId,
      text:
        via === "pelelang"
          ? negoApprovedDealMessage(created)
          : via === "negotiate"
            ? negoAcceptedDealMessage(created)
            : dealMessage(created),
      dedupeKey: `deal:${created.id}`,
    });
    // Deal terkunci juga dikabari ke pelelang: dia yang mengurus pengambilan
    // dan pembayaran, jadi butuh tahu stok sudah direservasi dan piutangnya.
    const partner = await findPartner(tx, offer.partnerId);
    // Nomor mitra sama dengan nomor pelelang: konfirmasi deal cukup satu,
    // jangan kirim salinan pelelang ke HP yang sama.
    const partnerPhone = await findPartnerPhone(tx, offer.partnerId);
    if (partnerPhone && (await isPelelangPhoneDb(tx, partnerPhone))) return created;
    // Keputusan nego lewat WhatsApp: balasan pending ke pelelang adalah
    // konfirmasinya, jadi salinan deal terkunci tidak dikirim lagi.
    if (opts.notifyPelelang === false) return created;
    await enqueueNotification(tx, {
      partnerId: PELELANG_ID,
      text: dealLockedMessage({
        partnerName: partner?.name ?? offer.partnerId,
        kg: created.kg,
        pricePerKg: created.pricePerKg,
        receivable: created.receivable,
        dealId: created.id,
      }),
      dedupeKey: `deal-locked-pelelang:${created.id}`,
    });
    return created;
  });
  return { status: "accepted", offerId: offer.id, deal, via };
}

/** Tolak offer lalu alihkan jatahnya ke mitra berikutnya, satu transaksi. */
async function rejectOffer(
  offer: OfferRecord,
  input: RespondInput,
  ctx?: AuditContext,
): Promise<OfferOutcome> {
  await getDb().transaction(async (tx) => {
    const fresh = await findOfferForUpdate(tx, offer.id);
    if (!fresh) throw new NotFoundError("Penawaran tidak ditemukan.", "OFFER_NOT_FOUND");
    assertOfferOpen(fresh);
    assertTransition(fresh.status, "rejected");
    await setOfferStatus(tx, offer.id, "rejected");
    await logEvent(tx, "offer.rejected", offer.id, input, ctx);
  });
  // Stok bebas dicarikan ke antrean tunggu lebih dulu. Redistribusi biasa
  // hanya jalan kalau tidak ada antrean yang cocok menahan stok ini.
  const matched = await matchPartnerWaitlist(new Date(), {}, ctx);
  let matchedThisBatch = false;
  for (const requestId of matched) {
    const lines = await findRequestLines(getDb(), requestId);
    if (lines.some((line) => line.batchId === offer.batchId)) matchedThisBatch = true;
  }
  const redistributed = matchedThisBatch
    ? null
    : await getDb().transaction(async (tx) => {
        const fresh = await findOfferForUpdate(tx, offer.id);
        if (!fresh) return null;
        const next = await redistributeInTx(tx, fresh, ctx);
        if (!next && (await syncAllocationCompletion(tx, fresh.allocationId))) {
          await logEvent(tx, "allocation.completed", fresh.allocationId, { auto: true }, ctx);
        }
        return next;
      });
  return { status: "rejected", offerId: offer.id, redistributed };
}

/** Nego di dalam batas izin langsung jadi deal; di bawah batas naik ke approval pelelang. */
async function negotiateOffer(
  offer: OfferRecord,
  input: RespondInput,
  ctx?: AuditContext,
): Promise<OfferOutcome> {
  const db = getDb();
  const price = input.pricePerKg ?? offer.pricePerKg;
  const kg = input.kg ?? offer.kg;
  if (kg > offer.kg) {
    throw new ValidationError("Kilo nego melebihi kilo penawaran.", "EXCEEDED_OFFER_KG");
  }
  const partner = await findPartner(db, offer.partnerId);
  const floor = negoFloor(offer.pricePerKg, partner?.tengkulakPrice ?? 0);
  if (price >= floor) return acceptOffer(offer, kg, price, "negotiate", ctx);

  await db.transaction(async (tx) => {
    const fresh = await findOfferForUpdate(tx, offer.id);
    if (!fresh) throw new NotFoundError("Penawaran tidak ditemukan.", "OFFER_NOT_FOUND");
    assertOfferOpen(fresh);
    assertTransition(fresh.status, "negotiating");
    await markOfferNegotiating(tx, offer.id, { pricePerKg: price, kg });
    await logEvent(tx, "offer.negotiate_escalated", offer.id, { price, floor }, ctx);
    // Keputusan pelelang disiapkan sebagai pending deterministik di transaksi
    // yang sama: balasan YA/TIDAK dari nomor pelelang mengeksekusinya tanpa
    // tebakan model. Masa berlakunya mengikuti batas jawab penawaran.
    const partnerName = partner?.name ?? offer.partnerId;
    const batch = await findBatch(tx, offer.batchId);
    const fish = batch ? `${batch.species} grade ${batch.grade} ` : "";
    const now = new Date();
    await upsertOfferDecidePending(tx, {
      actorId: (await findPelelangUserId(tx)) ?? "wa-pelelang",
      offerId: offer.id,
      partnerId: offer.partnerId,
      partnerName,
      kg,
      pricePerKg: price,
      summary:
        `Usulan nego ${partnerName}: ${fish}${formatKg(kg)} di ${formatRupiah(price)}/kg, ` +
        `subtotal ${formatRupiah(subtotalKg(kg, price))}`,
      expiresAt: new Date(Math.min(fresh.deadlineAt.getTime(), now.getTime() + 30 * 60_000)),
      now,
    });
    await enqueueNotification(tx, {
      partnerId: PELELANG_ID,
      text: escalationMessage({
        partnerName: partner?.name ?? offer.partnerId,
        offerId: offer.id,
        kg,
        pricePerKg: price,
        floor,
      }),
      dedupeKey: `escalate:${offer.id}:${price}:${kg}`,
    });
  });
  return { status: "negotiating", offerId: offer.id, pricePerKg: price, floor };
}

export async function respondOffer(
  offerId: string,
  input: RespondInput,
  actorPartnerId?: string,
  ctx?: AuditContext,
): Promise<OfferOutcome> {
  const offer = await findOffer(getDb(), offerId);
  if (!offer) throw new NotFoundError("Penawaran tidak ditemukan.", "OFFER_NOT_FOUND");
  if (actorPartnerId && actorPartnerId !== offer.partnerId) {
    throw new ForbiddenError(
      "Mitra hanya bisa merespons penawarannya sendiri.",
      "FORBIDDEN_OFFER_OWNER",
    );
  }
  if (input.action === "reject") return rejectOffer(offer, input, ctx);
  if (input.action === "negotiate") return negotiateOffer(offer, input, ctx);

  // Guardrail: offer yang sedang nego di luar batas tidak boleh diterima
  // agent/mitra sendiri. Hanya approval eksplisit pelelang yang membuka.
  if (offer.status === "negotiating" && !input.approvedByPelelang) {
    throw new ConflictError(
      "Offer sedang nego di luar batas izin, butuh approval eksplisit pelelang sebelum diterima.",
      "ESCALATED_NEGOTIATION_LOCKED",
    );
  }
  // Offer yang sudah nego di luar batas: deal memakai harga dan kilo hasil nego
  // yang tersimpan di baris offer, bukan harga penawaran awal.
  const kg = input.kg ?? offer.negotiatedKg ?? offer.kg;
  const pricePerKg = offer.negotiatedPricePerKg ?? offer.pricePerKg;
  // Accept tidak boleh menyelipkan harga baru: perubahan harga wajib lewat
  // negotiate supaya batas izin dan approval pelelang tetap diperiksa.
  if (input.pricePerKg !== undefined && input.pricePerKg !== pricePerKg) {
    throw new ValidationError(
      "Harga accept berbeda dari harga penawaran. Pakai action negotiate untuk usul harga baru.",
      "INVALID_ACCEPT_PRICE",
    );
  }
  if (kg > offer.kg) {
    throw new ValidationError("Kilo accept melebihi kilo penawaran.", "EXCEEDED_OFFER_KG");
  }
  return acceptOffer(offer, kg, pricePerKg, input.approvedByPelelang ? "pelelang" : "accept", ctx);
}

/**
 * Keputusan manusia atas nego yang dieskalasi (di bawah batas izin).
 * Hanya dipanggil dari endpoint pelelang dengan konfirmasi eksplisit; agent
 * tidak punya tool untuk ini. Deal memakai harga & kilo nego yang tersimpan.
 */
export async function decideEscalatedOffer(
  offerId: string,
  decision: "accept" | "reject",
  ctx?: AuditContext,
  opts: { notifyPelelang?: boolean } = {},
): Promise<OfferOutcome> {
  const offer = await findOffer(getDb(), offerId);
  if (!offer) throw new NotFoundError("Penawaran tidak ditemukan.", "OFFER_NOT_FOUND");
  assertOfferOpen(offer);
  if (offer.status !== "negotiating") {
    throw new ConflictError(
      `Penawaran berstatus ${offer.status}, tidak ada nego yang menunggu keputusan pelelang.`,
      "INVALID_STATE_TRANSITION",
    );
  }
  const outcome =
    decision === "reject"
      ? await rejectOffer(offer, { action: "reject" }, ctx)
      : await acceptOffer(
          offer,
          offer.negotiatedKg ?? offer.kg,
          offer.negotiatedPricePerKg ?? offer.pricePerKg,
          "pelelang",
          ctx,
          opts,
        );
  // Permintaan keputusan WhatsApp yang masih menunggu untuk penawaran ini
  // ditutup: keputusan sudah diambil, balasan YA berikutnya tidak boleh
  // mengeksekusi apa pun lagi.
  await cancelOfferDecidePendings(getDb(), offerId);
  await logEvent(getDb(), "offer.negotiation_decided", offerId, { decision }, ctx);
  if (outcome.status === "rejected") {
    await enqueueNotification(getDb(), {
      partnerId: offer.partnerId,
      text: negoDecisionRejectedMessage({
        pricePerKg: offer.negotiatedPricePerKg ?? offer.pricePerKg,
        redistributed: outcome.redistributed !== null,
      }),
      dedupeKey: `nego-decision-reject:${offerId}`,
    });
  }
  return outcome;
}
