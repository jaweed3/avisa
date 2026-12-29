import { getDb } from "../../infra/db/client";
import { findAllocationForUpdate, findAllocationLines } from "../../infra/db/repo/allocations";
import { findBatch } from "../../infra/db/repo/batches";
import { logEvent } from "../../infra/db/repo/events";
import type { OfferRecord } from "../../infra/db/repo/mappers";
import {
  findExpirableOffers,
  findOffer,
  findOfferForUpdate,
  findOffers,
  insertOffers,
  setOfferStatus,
  type NewOfferRow,
} from "../../infra/db/repo/offers";
import { findPartner, findPartners } from "../../infra/db/repo/partners";
import type { Executor } from "../../infra/db/types";
import { enqueueSimulated } from "../../infra/whatsapp/simulated";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../shared/errors";
import { newId } from "../../shared/id";
import type { RespondInput } from "../../shared/schemas";
import { allocate, negoFloor } from "../allocation/allocate";
import { reserveStock } from "../deals/service";
import { assertTransition } from "./state";

export const OFFER_DEADLINE_MINUTES = 30;

export type RedistributedOffer = NewOfferRow & { partnerName: string };

/**
 * Terbitkan offer untuk satu alokasi di dalam transaksi pemanggil. Idempoten:
 * kalau offer alokasi itu sudah ada, itu yang dikembalikan, tidak dobel kirim.
 */
export async function dispatchOffers(exec: Executor, allocationId: string): Promise<OfferRecord[]> {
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
  for (const row of rows) {
    await enqueueSimulated(
      exec,
      row.partnerId,
      `Penawaran Avisa: ${row.kg} kg, Rp${row.pricePerKg}/kg, balas sebelum ${deadline.toISOString()}.`,
      `offer:${row.id}`,
    );
    await logEvent(exec, "offer.sent", row.id, row);
  }
  return findOffers(exec, { allocationId });
}

/** Kirim penawaran hanya untuk alokasi yang sudah approved (approval gate di server). */
export async function sendOffers(allocationId: string): Promise<OfferRecord[]> {
  return getDb().transaction(async (tx) => {
    const alloc = await findAllocationForUpdate(tx, allocationId);
    if (!alloc) throw new NotFoundError("Alokasi tidak ditemukan.");
    if (alloc.status !== "approved") {
      throw new ConflictError(
        "Approval gate: alokasi belum di-approve pelelang, penawaran tidak dikirim.",
      );
    }
    return dispatchOffers(tx, allocationId);
  });
}

export async function listOffers(partnerId?: string): Promise<OfferRecord[]> {
  return findOffers(getDb(), partnerId ? { partnerId } : {});
}

export async function getOffer(id: string): Promise<OfferRecord | null> {
  return findOffer(getDb(), id);
}

/** Kunci deal di dalam transaksi pemanggil: reservasi stok lalu state offer jadi accepted. */
async function acceptOffer(offer: OfferRecord, kg: number, pricePerKg: number, next: string) {
  const deal = await getDb().transaction(async (tx) => {
    const fresh = await findOfferForUpdate(tx, offer.id);
    if (!fresh) throw new NotFoundError("Penawaran tidak ditemukan.");
    assertTransition(fresh.status, "accepted");
    const created = await reserveStock(tx, { offer: fresh, kg, pricePerKg });
    await setOfferStatus(tx, offer.id, "accepted");
    await logEvent(tx, "deal.locked", created.id, created);
    await enqueueSimulated(
      tx,
      offer.partnerId,
      `Deal terkunci: ${kg} kg, Rp${pricePerKg}/kg, piutang Rp${created.receivable}.`,
      `deal:${created.id}`,
    );
    return created;
  });
  return { offer: { id: offer.id, status: "accepted" as const }, deal, next, redistributed: null };
}

export async function respondOffer(offerId: string, input: RespondInput, actorPartnerId?: string) {
  const db = getDb();
  const offer = await findOffer(db, offerId);
  if (!offer) throw new NotFoundError("Penawaran tidak ditemukan.");
  if (actorPartnerId && actorPartnerId !== offer.partnerId) {
    throw new ForbiddenError("Mitra hanya bisa merespons penawarannya sendiri.");
  }

  if (input.action === "reject") {
    const redistributed = await db.transaction(async (tx) => {
      const fresh = await findOfferForUpdate(tx, offerId);
      if (!fresh) throw new NotFoundError("Penawaran tidak ditemukan.");
      assertTransition(fresh.status, "rejected");
      await setOfferStatus(tx, offerId, "rejected");
      await logEvent(tx, "offer.rejected", offerId, input);
      return redistributeInTx(tx, fresh);
    });
    return {
      offer: { id: offerId, status: "rejected" as const },
      deal: null,
      next: redistributed
        ? `Ditolak, jatah dialihkan ke ${redistributed.partnerName}.`
        : "Ditolak, tidak ada mitra pengganti.",
      redistributed,
    };
  }

  if (input.action === "negotiate") {
    const price = input.pricePerKg ?? offer.pricePerKg;
    const kg = input.kg ?? offer.kg;
    if (kg > offer.kg) throw new ValidationError("Kilo nego melebihi kilo penawaran.");
    const partner = await findPartner(db, offer.partnerId);
    const floor = negoFloor(offer.pricePerKg, partner?.tengkulakPrice ?? 0);
    if (price < floor) {
      await db.transaction(async (tx) => {
        const fresh = await findOfferForUpdate(tx, offerId);
        if (!fresh) throw new NotFoundError("Penawaran tidak ditemukan.");
        assertTransition(fresh.status, "negotiating");
        await setOfferStatus(tx, offerId, "negotiating");
        await logEvent(tx, "offer.negotiate_escalated", offerId, { price, floor });
      });
      return {
        offer: { id: offerId, status: "negotiating" as const },
        deal: null,
        next: `Harga Rp${price}/kg di bawah batas izin Rp${floor}/kg, naik ke pelelang. Klaim izin tidak dianggap izin.`,
        redistributed: null,
      };
    }
    // Dalam batas izin: agent jawab sendiri, deal terkunci di harga nego.
    return acceptOffer(offer, kg, price, `Nego Rp${price}/kg dalam batas izin, deal terkunci.`);
  }

  // Guardrail: offer yang sedang nego di luar batas tidak boleh diterima
  // agent/mitra sendiri. Hanya approval eksplisit pelelang yang membuka.
  if (offer.status === "negotiating" && !input.approvedByPelelang) {
    throw new ConflictError(
      "Offer sedang nego di luar batas izin, butuh approval eksplisit pelelang sebelum diterima.",
    );
  }
  return acceptOffer(offer, input.kg ?? offer.kg, offer.pricePerKg, "Diterima, deal terkunci.");
}

/** Alihkan jatah offer yang ditolak/kedaluwarsa ke mitra berikutnya yang cocok. */
async function redistributeInTx(
  exec: Executor,
  offer: OfferRecord,
): Promise<RedistributedOffer | null> {
  const batch = await findBatch(exec, offer.batchId);
  if (!batch) return null;
  const partnerList = await findPartners(exec);
  const batchOffers = await findOffers(exec, { batchId: offer.batchId });
  const alreadyOffered = new Set(batchOffers.map((o) => o.partnerId));
  const active = batchOffers.filter((o) => o.status === "sent" || o.status === "accepted");
  const used = new Map<string, number>();
  for (const o of active) used.set(o.partnerId, (used.get(o.partnerId) ?? 0) + o.kg);
  const candidates = partnerList.filter((p) => !alreadyOffered.has(p.id));
  const lines = allocate(
    { id: batch.id, species: batch.species, kg: offer.kg, grade: batch.grade },
    candidates,
    used,
  );
  const line = lines[0];
  if (!line) return null;
  const deadline = new Date(Date.now() + OFFER_DEADLINE_MINUTES * 60_000);
  const row: NewOfferRow = {
    id: newId(),
    allocationId: offer.allocationId,
    batchId: offer.batchId,
    partnerId: line.partnerId,
    kg: line.kg,
    pricePerKg: line.pricePerKg,
    status: "sent",
    deadlineAt: deadline,
  };
  await insertOffers(exec, [row]);
  await enqueueSimulated(
    exec,
    row.partnerId,
    `Penawaran alihan Avisa: ${row.kg} kg, Rp${row.pricePerKg}/kg.`,
    `offer:${row.id}`,
  );
  await logEvent(exec, "offer.redistributed", row.id, { from: offer.id, ...row });
  return { ...row, partnerName: line.partnerName };
}

export async function redistributeOffer(offerId: string): Promise<RedistributedOffer | null> {
  return getDb().transaction(async (tx) => {
    const offer = await findOffer(tx, offerId);
    if (!offer) throw new NotFoundError("Penawaran tidak ditemukan.");
    return redistributeInTx(tx, offer);
  });
}

/** Poller kedaluwarsa: offer lewat deadline jadi expired lalu redistribusi. */
export async function expireOffers(now = new Date()) {
  const db = getDb();
  const stale = await findExpirableOffers(db, now);
  const results: Array<{ expired: string; redistributed: RedistributedOffer | null }> = [];
  for (const offer of stale) {
    const result = await db.transaction(async (tx) => {
      const fresh = await findOfferForUpdate(tx, offer.id);
      if (!fresh) return null;
      assertTransition(fresh.status, "expired");
      await setOfferStatus(tx, offer.id, "expired");
      await logEvent(tx, "offer.expired", offer.id, {});
      return { expired: offer.id, redistributed: await redistributeInTx(tx, fresh) };
    });
    if (result) results.push(result);
  }
  return results;
}
