import type { BatchRecord, OfferRecord } from "../../db/repo/mappers";
import { iso } from "./iso";

export function serializeOffer(offer: OfferRecord, batch?: BatchRecord | null) {
  return {
    id: offer.id,
    allocation_id: offer.allocationId,
    batch_id: offer.batchId,
    partner_id: offer.partnerId,
    kg: offer.kg,
    price_per_kg: offer.pricePerKg,
    negotiated_price_per_kg: offer.negotiatedPricePerKg,
    negotiated_kg: offer.negotiatedKg,
    redistributed_offer_id: offer.redistributedOfferId ?? null,
    status: offer.status,
    deadline_at: iso(offer.deadlineAt),
    created_at: iso(offer.createdAt),
    ...(batch
      ? {
          species: batch.species,
          grade: batch.grade,
          ice: batch.ice,
          photos: Array.isArray(batch.photos) ? batch.photos : [],
          origin_label: batch.originLabel ?? null,
          condition_note: batch.conditionNote ?? null,
        }
      : {}),
  };
}
