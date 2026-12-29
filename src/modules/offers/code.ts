export const OFFER_CODE_LENGTH = 6;

/** Kode pendek offer untuk percakapan WhatsApp: 6 karakter awal id (UUID). */
export function offerCode(offerId: string): string {
  return offerId.slice(0, OFFER_CODE_LENGTH).toLowerCase();
}

/** Kode yang disebut mitra di pesannya, mis. "nego 27000 #a3f9c1". */
export function extractOfferCode(text: string): string | null {
  const match = text.match(/#([0-9a-f]{6})/i);
  return match?.[1]?.toLowerCase() ?? null;
}
