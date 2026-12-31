import { getDb } from "../../db/client";
import { findAllocationForUpdate, findAllocationLines } from "../../db/repo/allocations";
import { logEvent } from "../../db/repo/events";
import type { OfferRecord } from "../../db/repo/mappers";
import type { AuditContext } from "../../shared/agent";
import {
  findOffer,
  findOfferForUpdate,
  findOffers,
  insertOffers,
  markOfferNegotiating,
  setOfferStatus,
  type NewOfferRow,
} from "../../db/repo/offers";
import { findBatchesByIds } from "../../db/repo/batches";
import { findPartner } from "../../db/repo/partners";
import type { Executor } from "../../db/types";
import { enqueueNotification } from "../notifications/service";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../shared/errors";
import { newId } from "../../shared/id";
import type { RespondInput } from "../../shared/schemas";
import { negoFloor } from "../allocation/allocate";
import { reserveStock } from "../deals/service";
import { dealLockedMessage, dealMessage, escalationMessage, offerMessage } from "./messages";
import type { OfferOutcome } from "./outcome";
import { redistributeInTx } from "./redistribute";
import { assertTransition, OFFER_DEADLINE_MINUTES } from "./state";

export type { OfferOutcome, RedistributedOffer } from "./outcome";
export type { BatchOfferExpiry, ExpiredOfferResult } from "./redistribute";
export { expireOffers, expireOffersForBatchInTx, redistributeOffer } from "./redistribute";
export { OFFER_DEADLINE_MINUTES } from "./state";

/**
 * Terbitkan offer untuk satu alokasi di dalam transaksi pemanggil. Idempoten:
 * kalau offer alokasi itu sudah ada, itu yang dikembalikan, tidak dobel kirim.
 */
export async function dispatchOffers(
  exec: Executor,
  allocationId: string,
  ctx?: AuditContext,
): Promise<OfferRecord[]> {
  const existing = await findOffers(exec, { allocationId });
  if (existing.length > 0) return existing;
  const items = await findAllocationLines(exec, allocationId);
  const deadline = new Date(Date.now() + OFFER_DEADLINE_MINUTES * 60_000);
  const rows: NewOfferRow[] = items.map((line) => ({
    id: newId(),
    allocationId,
    batchId: line.batchId,
    partnerId: line.partnerId,
    kg: line.kg,
    pricePerKg: line.pricePerKg,
    status: "sent",
    deadlineAt: deadline,
  }));
  await insertOffers(exec, rows);
  const batches = await findBatchesByIds(
    exec,
    rows.map((row) => row.batchId),
  );
  const batchById = new Map(batches.map((batch) => [batch.id, batch]));
  for (const row of rows) {
    const batch = batchById.get(row.batchId);
    await enqueueNotification(exec, {
      partnerId: row.partnerId,
      text: offerMessage({
        offerId: row.id,
        species: batch?.species,
        grade: batch?.grade,
        kg: row.kg,
        pricePerKg: row.pricePerKg,
        deadlineAt: deadline,
      }),
      dedupeKey: `offer:${row.id}`,
    });
    await logEvent(exec, "offer.sent", row.id, row, ctx);
  }
  return findOffers(exec, { allocationId });
}

/** Kirim penawaran hanya untuk alokasi yang sudah approved (approval gate di server). */
export async function sendOffers(allocationId: string, ctx?: AuditContext): Promise<OfferRecord[]> {
  return getDb().transaction(async (tx) => {
    const alloc = await findAllocationForUpdate(tx, allocationId);
    if (!alloc) throw new NotFoundError("Alokasi tidak ditemukan.", "ALLOCATION_NOT_FOUND");
    if (alloc.status !== "approved") {
      throw new ConflictError(
        "Approval gate: alokasi belum di-approve pelelang, penawaran tidak dikirim.",
        "APPROVAL_GATE_LOCKED",
      );
    }
    return dispatchOffers(tx, allocationId, ctx);
  });
}

export async function listOffers(partnerId?: string): Promise<OfferRecord[]> {
  return findOffers(getDb(), partnerId ? { partnerId } : {});
}

export async function getOffer(id: string): Promise<OfferRecord | null> {
  return findOffer(getDb(), id);
}

/** Kunci deal di dalam transaksi: reservasi stok lalu state offer jadi accepted. */
async function acceptOffer(
  offer: OfferRecord,
  kg: number,
  pricePerKg: number,
  via: "accept" | "negotiate" | "pelelang",
  ctx?: AuditContext,
): Promise<OfferOutcome> {
  const deal = await getDb().transaction(async (tx) => {
    const fresh = await findOfferForUpdate(tx, offer.id);
    if (!fresh) throw new NotFoundError("Penawaran tidak ditemukan.", "OFFER_NOT_FOUND");
    assertTransition(fresh.status, "accepted");
    const created = await reserveStock(tx, { offer: fresh, kg, pricePerKg });
    await setOfferStatus(tx, offer.id, "accepted");
    await logEvent(tx, "deal.locked", created.id, created, ctx);
    await enqueueNotification(tx, {
      partnerId: offer.partnerId,
      text: dealMessage(created),
      dedupeKey: `deal:${created.id}`,
    });
    // Deal terkunci juga dikabari ke pelelang: dia yang mengurus pengambilan
    // dan pembayaran, jadi butuh tahu stok sudah direservasi dan piutangnya.
    const partner = await findPartner(tx, offer.partnerId);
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
  const redistributed = await getDb().transaction(async (tx) => {
    const fresh = await findOfferForUpdate(tx, offer.id);
    if (!fresh) throw new NotFoundError("Penawaran tidak ditemukan.", "OFFER_NOT_FOUND");
    assertTransition(fresh.status, "rejected");
    await setOfferStatus(tx, offer.id, "rejected");
    await logEvent(tx, "offer.rejected", offer.id, input, ctx);
    return redistributeInTx(tx, fresh, ctx);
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
    assertTransition(fresh.status, "negotiating");
    await markOfferNegotiating(tx, offer.id, { pricePerKg: price, kg });
    await logEvent(tx, "offer.negotiate_escalated", offer.id, { price, floor }, ctx);
    await enqueueNotification(tx, {
      partnerId: PELELANG_ID,
      text: escalationMessage({
        partnerName: partner?.name ?? offer.partnerId,
        offerId: offer.id,
        kg,
        pricePerKg: price,
        floor,
      }),
      dedupeKey: `escalate:${offer.id}:${price}`,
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
): Promise<OfferOutcome> {
  const offer = await findOffer(getDb(), offerId);
  if (!offer) throw new NotFoundError("Penawaran tidak ditemukan.", "OFFER_NOT_FOUND");
  if (offer.status !== "negotiating") {
    throw new ConflictError(
      `Penawaran berstatus ${offer.status}, tidak ada nego yang menunggu keputusan pelelang.`,
      "INVALID_STATE_TRANSITION",
    );
  }
  await logEvent(getDb(), "offer.negotiation_decided", offerId, { decision }, ctx);
  if (decision === "reject") return rejectOffer(offer, { action: "reject" }, ctx);
  const kg = offer.negotiatedKg ?? offer.kg;
  const pricePerKg = offer.negotiatedPricePerKg ?? offer.pricePerKg;
  return acceptOffer(offer, kg, pricePerKg, "pelelang", ctx);
}
