import type { AuditContext } from "../../shared/agent";
import { decidePartnerRequestInternal, expirePartnerRequestsInternal } from "./hold";
import { quotePartnerRequestInternal } from "./quote";
import { matchPartnerWaitlist } from "./waitlist";

export {
  REQUEST_HOLD_MINUTES,
  REQUEST_QUOTE_MINUTES,
  WAITLIST_OFFER_MINUTES,
  type PartnerRequestQuote,
  type PartnerRequestQuoteInput,
  type RequestAlternative,
} from "./availability";
export {
  cancelPartnerRequest,
  holdActivePartnerRequest,
  type DecidePartnerRequestResult,
  type HoldPartnerRequestResult,
} from "./hold";
export {
  cancelPartnerWaitlist,
  getPartnerRequest,
  getPartnerWaitlist,
  expirePartnerWaitlist,
  joinPartnerWaitlist,
  joinWaitlistFromLatestQuote,
  matchPartnerWaitlist,
  rejectWaitlistOffer,
  type JoinWaitlistInput,
  type MatchWaitlistOptions,
  type WaitlistResult,
} from "./waitlist";

/** Quote langsung sesudah antrean lama yang cocok dicarikan stok. */
export async function quotePartnerRequest(
  partnerId: string,
  input: Parameters<typeof quotePartnerRequestInternal>[1],
  now: Date = new Date(),
  ctx?: AuditContext,
) {
  await matchPartnerWaitlist(now, {}, ctx);
  return quotePartnerRequestInternal(partnerId, input, now, ctx);
}

/** Keputusan pelelang; stok bebas atau sisa antrean langsung dicarikan lagi. */
export async function decidePartnerRequest(
  requestId: string,
  decision: "accept" | "reject",
  now: Date = new Date(),
  ctx?: AuditContext,
) {
  const result = await decidePartnerRequestInternal(requestId, decision, now, ctx);
  await matchPartnerWaitlist(now, {}, ctx);
  return result;
}

/** Kedaluwarsa tahanan; stok yang bebas langsung dicarikan ke antrean berikutnya. */
export async function expirePartnerRequests(now: Date = new Date()): Promise<string[]> {
  const expired = await expirePartnerRequestsInternal(now);
  if (expired.length > 0) await matchPartnerWaitlist(now);
  return expired;
}
