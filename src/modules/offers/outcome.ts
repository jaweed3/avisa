import type { NewDealRow } from "../../infra/db/repo/deals";
import type { NewOfferRow } from "../../infra/db/repo/offers";
import { dealMessage, formatRupiah } from "./messages";

export type RedistributedOffer = NewOfferRow & { partnerName: string };

/**
 * Keputusan domain atas satu respons mitra. Isinya data saja: id, status, angka.
 * Kalimat untuk manusia dirakit adapter lewat offerOutcomeMessage, jadi copy bisa
 * berubah tanpa menyentuh aturan state, harga, atau stok.
 */
export type OfferOutcome =
  | {
      status: "accepted";
      offerId: string;
      deal: NewDealRow;
      via: "accept" | "negotiate" | "pelelang";
    }
  | { status: "negotiating"; offerId: string; pricePerKg: number; floor: number }
  | { status: "rejected"; offerId: string; redistributed: RedistributedOffer | null };

/** Satu-satunya tempat kalimat respons mitra dirangkai. */
export function offerOutcomeMessage(outcome: OfferOutcome): string {
  switch (outcome.status) {
    case "accepted":
      if (outcome.via === "negotiate") {
        return `Usulan harganya bisa kami terima. ${dealMessage(outcome.deal)}`;
      }
      if (outcome.via === "pelelang") {
        return `Sudah disetujui pelelang. ${dealMessage(outcome.deal)}`;
      }
      return dealMessage(outcome.deal);
    case "negotiating":
      // Batas izin pelelang tidak dibocorkan ke mitra.
      return (
        `Usulan ${formatRupiah(outcome.pricePerKg)}/kg kami terima dulu ya. ` +
        "Harga itu perlu persetujuan pelelang, nanti kami kabari begitu ada keputusan."
      );
    case "rejected":
      return "Baik, terima kasih sudah mengabari. Jatahnya kami tawarkan ke mitra lain dulu ya.";
  }
}
