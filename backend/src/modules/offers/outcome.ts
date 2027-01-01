import type { NewDealRow } from "../../db/repo/deals";
import type { NewOfferRow } from "../../db/repo/offers";
import type { AppError } from "../../shared/errors";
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

/**
 * Satu-satunya tempat kalimat respons mitra dirangkai. Nadanya petugas TPI
 * yang luwes: bahasa internal guardrail (klaim izin, batas izin, eskalasi)
 * tidak pernah tampil, dan kode penawaran tidak ditempel di tiap balasan.
 */
export function offerOutcomeMessage(outcome: OfferOutcome): string {
  switch (outcome.status) {
    case "accepted":
      if (outcome.via === "negotiate") {
        return (
          `Usulan *${formatRupiah(outcome.deal.pricePerKg)}/kg* ya Pak/Bu, bisa kami terima. ` +
          dealMessage(outcome.deal)
        );
      }
      if (outcome.via === "pelelang") {
        return `Kabar baik Pak/Bu, usulan harganya disetujui pelelang. ${dealMessage(outcome.deal)}`;
      }
      return dealMessage(outcome.deal);
    case "negotiating":
      // Batas harga pelelang tidak dibocorkan ke mitra, cukup disebut wajar.
      return (
        `Maaf Pak/Bu, usulan *${formatRupiah(outcome.pricePerKg)}/kg* sepertinya belum bisa ` +
        "saya setujui sendiri, masih di bawah harga yang biasa kami terima. " +
        "Saya tanyakan dulu ke pelelangnya ya, nanti saya kabari lagi begitu ada keputusan."
      );
    case "rejected":
      // Kalimat mengikuti hasil pengalihan sebenarnya, jangan menjanjikan
      // jatah sudah ditawarkan ke mitra lain kalau pengalihannya terblokir.
      return outcome.redistributed
        ? "Baik Pak/Bu, terima kasih sudah mengabari. Jatahnya saya tawarkan ke mitra lain dulu ya, semoga lain kali cocok."
        : "Baik Pak/Bu, terima kasih sudah mengabari. Tidak apa-apa, semoga penawaran berikutnya lebih cocok ya.";
  }
}

/**
 * Error domain tidak pernah dikirim mentah ke manusia. Kode mesin dipetakan
 * ke kalimat yang bisa dipahami mitra; detail aslinya tetap di log audit.
 */
export function humanOfferErrorMessage(error: AppError): string {
  switch (error.code) {
    case "ESCALATED_NEGOTIATION_LOCKED":
      return (
        "Maaf Pak/Bu, usulan harga tadi masih saya tanyakan ke pelelang, " +
        "jadi belum bisa saya kunci sekarang. Nanti saya kabari begitu ada jawaban ya."
      );
    case "INVALID_ACCEPT_PRICE":
      return (
        "Maaf Pak/Bu, kalau harganya mau diubah, sebut saja harga usulannya ya, " +
        "misalnya NEGO 26000. Nanti saya bantu proses."
      );
    case "EXCEEDED_OFFER_KG":
      return (
        "Maaf Pak/Bu, kilo yang disebut melebihi jatah penawaran ini. " +
        "Boleh sebut kilo yang mau diambil sesuai jatahnya ya."
      );
    case "INVALID_STATE_TRANSITION":
      return (
        "Maaf Pak/Bu, penawaran ini sudah tidak aktif lagi. " +
        "Kalau ada penawaran baru, saya kabari lewat WhatsApp ini ya."
      );
    case "OFFER_NOT_FOUND":
    case "FORBIDDEN_OFFER_OWNER":
      return "Maaf Pak/Bu, penawaran itu tidak saya temukan untuk nomor ini. Boleh cek lagi pesan penawarannya ya.";
    case "CAPACITY_EXCEEDED":
      return "Maaf Pak/Bu, jatah hari ini sepertinya sudah penuh. Nanti saya kabari lagi kalau ada jatah berikutnya ya.";
    case "INSUFFICIENT_STOCK":
      return "Maaf Pak/Bu, stok ikannya sudah habis diambil mitra lain. Nanti saya kabari kalau ada tangkapan baru ya.";
    default:
      return "Maaf Pak/Bu, pesan tadi belum bisa saya proses. Boleh diulang dengan kalimat yang lebih jelas ya.";
  }
}

/** Satu pertanyaan klarifikasi harga, tanpa memproses deal/nego apa pun. */
export const PRICE_CLARIFY_MESSAGE =
  "Maaf Pak/Bu, harga usulannya belum terbaca jelas di saya. " +
  "Maksudnya berapa per kilo ya? Misalnya NEGO 26000.";
