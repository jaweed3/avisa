import { Elysia } from "elysia";
import { requireRole, sanitizeOfferRespondInput } from "../lib/auth-guard";
import { httpRespondSchema, toRespondInput } from "../lib/http-schemas";
import { ok } from "../lib/response";
import {
  serializeDeal,
  serializeExpiredResult,
  serializeOffer,
  serializeRedistributedOffer,
} from "../lib/serializers";
import { offerOutcomeMessage } from "../modules/offers/outcome";
import {
  expireOffers,
  listOffers,
  redistributeOffer,
  respondOffer,
} from "../modules/offers/service";
import { offerStatusSchema } from "../shared/status";

export const offersRoutes = new Elysia()
  .get("/offers", async ({ request, query }) => {
    const actor = await requireRole(request.headers, ["pelelang", "mitra"]);
    // Mitra wajib dibatasi ke partnerId miliknya di server, tidak boleh mengintip query lain.
    const partnerId =
      actor.role === "mitra"
        ? (actor.partnerId ?? undefined)
        : typeof query.partner_id === "string" && query.partner_id
          ? query.partner_id
          : undefined;
    const statusFilter =
      typeof query.status === "string" && query.status
        ? offerStatusSchema.parse(query.status)
        : undefined;
    const items = await listOffers(partnerId);
    const filtered = statusFilter ? items.filter((offer) => offer.status === statusFilter) : items;
    return ok("Daftar penawaran berhasil dimuat.", { items: filtered.map(serializeOffer) });
  })
  .post("/offers/:id/respond", async ({ request, params, body }) => {
    const actor = await requireRole(request.headers, ["pelelang", "mitra"]);
    const parsed = httpRespondSchema.parse(body);
    const input = sanitizeOfferRespondInput(actor, toRespondInput(parsed));
    const outcome = await respondOffer(
      params.id,
      input,
      actor.role === "mitra" ? (actor.partnerId ?? undefined) : undefined,
    );
    const message =
      outcome.status === "accepted"
        ? outcome.via === "negotiate"
          ? "Negosiasi disetujui otomatis dalam batas izin dan transaksi dikunci."
          : "Penawaran diterima dan transaksi dikunci."
        : outcome.status === "negotiating"
          ? "Usulan negosiasi dinaikkan ke persetujuan pelelang."
          : outcome.redistributed
            ? "Penawaran ditolak dan stok dialihkan ke mitra alternatif."
            : "Penawaran ditolak; belum ada mitra alternatif yang memenuhi kapasitas.";
    return ok(message, {
      offer: { id: outcome.offerId, status: outcome.status },
      deal: outcome.status === "accepted" ? serializeDeal(outcome.deal) : null,
      next: offerOutcomeMessage(outcome),
      redistributed:
        outcome.status === "rejected" ? serializeRedistributedOffer(outcome.redistributed) : null,
    });
  })
  .post("/offers/expire", async ({ request }) => {
    await requireRole(request.headers, ["pelelang"]);
    const results = await expireOffers();
    return ok("Proses kedaluwarsa penawaran selesai.", {
      items: results.map(serializeExpiredResult),
    });
  })
  .post("/offers/:id/redistribute", async ({ request, params }) => {
    await requireRole(request.headers, ["pelelang"]);
    const redistributed = await redistributeOffer(params.id);
    return ok(
      redistributed
        ? "Stok berhasil dialihkan ke mitra alternatif."
        : "Belum ada mitra alternatif yang memenuhi kapasitas.",
      { redistributed: serializeRedistributedOffer(redistributed) },
    );
  });
