import { ConflictError } from "../../shared/errors";
import type { OfferStatus } from "../../shared/status";

export type { OfferStatus };

/** Batas waktu mitra menjawab penawaran, dipakai saat offer diterbitkan dan dialihkan. */
export const OFFER_DEADLINE_MINUTES = 30;

export const OFFER_TRANSITIONS: Record<OfferStatus, OfferStatus[]> = {
  sent: ["accepted", "rejected", "negotiating", "expired"],
  // negotiating -> negotiating: mitra boleh memperbaiki angka nego selama belum diputus pelelang.
  negotiating: ["accepted", "rejected", "expired", "negotiating"],
  accepted: [],
  rejected: [],
  expired: [],
};

export function canTransition(from: OfferStatus, to: OfferStatus): boolean {
  return OFFER_TRANSITIONS[from].includes(to);
}

export function assertTransition(from: OfferStatus, to: OfferStatus): void {
  if (!canTransition(from, to)) {
    throw new ConflictError(
      `Penawaran berstatus ${from} tidak bisa menjadi ${to}.`,
      "INVALID_STATE_TRANSITION",
    );
  }
}
