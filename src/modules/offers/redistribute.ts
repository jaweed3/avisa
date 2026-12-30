import { getDb } from "../../infra/db/client";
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
import { lockPartnerRows } from "../../infra/db/repo/partners";
import type { Executor } from "../../infra/db/types";
import { enqueueNotification } from "../notifications/service";
import { NotFoundError } from "../../shared/errors";
import { newId } from "../../shared/id";
import { allocate } from "../allocation/allocate";
import { buildCandidates, supplyBatchOf } from "../demand/service";
import { usedPartnerCapacity } from "../partners/capacity";
import { offerMessage } from "./messages";
import type { RedistributedOffer } from "./outcome";
import { assertTransition, OFFER_DEADLINE_MINUTES } from "./state";

export interface ExpiredOfferResult {
  expired: string;
  redistributed: RedistributedOffer | null;
}

/** Alihkan jatah offer yang ditolak/kedaluwarsa ke mitra berikutnya yang cocok. */
export async function redistributeInTx(
  exec: Executor,
  offer: OfferRecord,
): Promise<RedistributedOffer | null> {
  const batch = await findBatch(exec, offer.batchId);
  if (!batch) return null;
  await lockPartnerRows(exec);
  const batchOffers = await findOffers(exec, { batchId: offer.batchId });
  const alreadyOffered = new Set(batchOffers.map((o) => o.partnerId));
  // Kapasitas global hari ini, bukan cuma offer batch ini: mitra yang sudah
  // penuh dari batch lain (atau kebutuhannya habis) tidak boleh menerima alihan.
  const used = await usedPartnerCapacity(exec);
  const supply = supplyBatchOf(batch);
  const candidates = await buildCandidates(
    exec,
    { ...supply, kg: offer.kg },
    {
      usedCapacity: used,
      excludePartnerIds: alreadyOffered,
    },
  );
  const lines = allocate({ ...supply, kg: offer.kg }, candidates);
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
  await enqueueNotification(exec, {
    partnerId: row.partnerId,
    text: offerMessage({
      offerId: row.id,
      species: batch.species,
      grade: batch.grade,
      kg: row.kg,
      pricePerKg: row.pricePerKg,
      deadlineAt: deadline,
      redistributed: true,
    }),
    dedupeKey: `offer:${row.id}`,
  });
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
export async function expireOffers(now = new Date()): Promise<ExpiredOfferResult[]> {
  const db = getDb();
  const stale = await findExpirableOffers(db, now);
  const results: ExpiredOfferResult[] = [];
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
