import type { BatchInput, Partner, RespondInput } from "../shared/schemas";

/** Kontrak agent ke domain/DB. Implementasi sekarang di infra/db/repo.ts. */
export interface AllocationPort {
  listPartners(): Promise<Partner[]>;
  confirmBatches(batches: BatchInput[]): Promise<unknown[]>;
  planAllocation(batchIds: string[]): Promise<unknown>;
  approveAllocation(id: string): Promise<unknown>;
}
export interface OfferPort {
  sendOffers(allocationId: string): Promise<unknown[]>;
  respondOffer(offerId: string, input: RespondInput, actorPartnerId?: string): Promise<unknown>;
  redistributeOffer(offerId: string): Promise<unknown>;
  expireOffers(now?: Date): Promise<unknown[]>;
}
export interface DealPort {
  listDeals(): Promise<unknown[]>;
  settleDeal(dealId: string, actualKg: number, paidAmount: number): Promise<unknown>;
}
export interface NotifyPort {
  sendToPartner(partnerId: string, text: string, dedupeKey: string): Promise<void>;
}
