/**
 * Modul penawaran (permukaan publik). Implementasi dipecah per tanggung jawab:
 * - `dispatch.ts` : terbitkan/kirim penawaran dari alokasi approved
 * - `queries.ts`  : daftar penawaran
 * - `respond.ts`  : penerimaan, penolakan, nego, dan keputusan eskalasi nego
 * - `redistribute.ts` : kedaluwarsa & pengalihan penawaran
 */
export type { OfferOutcome, RedistributedOffer } from "./outcome";
export type { BatchOfferExpiry, ExpiredOfferResult } from "./redistribute";
export { expireOffers, expireOffersForBatchInTx, redistributeOffer } from "./redistribute";
export { OFFER_DEADLINE_MINUTES } from "./state";
export { dispatchOffers, sendOffers } from "./dispatch";
export { listOffers } from "./queries";
export { decideEscalatedOffer, respondOffer } from "./respond";
