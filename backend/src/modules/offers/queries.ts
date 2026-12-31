import { getDb } from "../../db/client";
import type { OfferRecord } from "../../db/repo/mappers";
import { findOffers } from "../../db/repo/offers";

export async function listOffers(partnerId?: string): Promise<OfferRecord[]> {
  return findOffers(getDb(), partnerId ? { partnerId } : {});
}
