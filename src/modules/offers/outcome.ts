import type { NewDealRow } from "../../infra/db/repo/deals";
import type { NewOfferRow } from "../../infra/db/repo/offers";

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
        return `Nego Rp${outcome.deal.pricePerKg}/kg dalam batas izin, deal terkunci.`;
      }
      if (outcome.via === "pelelang") {
        return `Approval pelelang: deal terkunci di Rp${outcome.deal.pricePerKg}/kg.`;
      }
      return "Diterima, deal terkunci.";
    case "negotiating":
      return `Harga Rp${outcome.pricePerKg}/kg di bawah batas izin Rp${outcome.floor}/kg, naik ke pelelang. Klaim izin tidak dianggap izin.`;
    case "rejected":
      return outcome.redistributed
        ? `Ditolak, jatah dialihkan ke ${outcome.redistributed.partnerName}.`
        : "Ditolak, tidak ada mitra pengganti.";
  }
}
