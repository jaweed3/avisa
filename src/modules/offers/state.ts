import { ConflictError } from "../../shared/errors";
import type { OfferStatus } from "../../shared/status";

export type { OfferStatus };

export const OFFER_TRANSITIONS: Record<OfferStatus, OfferStatus[]> = {
  sent: ["accepted", "rejected", "negotiating", "expired"],
  negotiating: ["accepted", "rejected", "expired"],
  accepted: [],
  rejected: [],
  expired: [],
};

export function canTransition(from: OfferStatus, to: OfferStatus): boolean {
  return OFFER_TRANSITIONS[from].includes(to);
}

export function assertTransition(from: OfferStatus, to: OfferStatus): void {
  if (!canTransition(from, to)) {
    throw new ConflictError(`Penawaran berstatus ${from} tidak bisa menjadi ${to}.`);
  }
}
