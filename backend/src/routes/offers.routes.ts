import { Elysia } from "elysia";
import { requireRole, sanitizeOfferRespondInput } from "../lib/auth-guard";
import { offerOutcomeMessage } from "../modules/offers/outcome";
import { expireOffers, listOffers, respondOffer } from "../modules/offers/service";
import { respondSchema } from "../shared/schemas";

export const offersRoutes = new Elysia()
  .get("/offers", async ({ request, query }) => {
    const actor = await requireRole(request.headers, ["pelelang", "mitra"]);
    // Mitra wajib dibatasi ke partnerId miliknya di server, tidak boleh mengintip query lain.
    const partnerId =
      actor.role === "mitra"
        ? (actor.partnerId ?? undefined)
        : typeof query.partnerId === "string" && query.partnerId
          ? query.partnerId
          : undefined;
    return listOffers(partnerId);
  })
  .post("/offers/:id/respond", async ({ request, params, body }) => {
    const actor = await requireRole(request.headers, ["pelelang", "mitra"]);
    const input = sanitizeOfferRespondInput(actor, respondSchema.parse(body));
    const outcome = await respondOffer(
      params.id,
      input,
      actor.role === "mitra" ? (actor.partnerId ?? undefined) : undefined,
    );
    return {
      offer: { id: outcome.offerId, status: outcome.status },
      deal: outcome.status === "accepted" ? outcome.deal : null,
      next: offerOutcomeMessage(outcome),
      redistributed: outcome.status === "rejected" ? outcome.redistributed : null,
    };
  })
  .post("/offers/expire", async ({ request }) => {
    await requireRole(request.headers, ["pelelang"]);
    return expireOffers();
  });
