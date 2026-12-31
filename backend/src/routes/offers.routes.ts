import { Elysia } from "elysia";
import { getDb } from "../db/client";
import { findBatch, findBatchesByIds } from "../db/repo/batches";
import { auditContext } from "../lib/audit";
import { requireRole, sanitizeOfferRespondInput } from "../lib/auth-guard";
import {
  httpApproveNegotiationSchema,
  httpRedistributeSchema,
  httpRespondSchema,
  toRespondInput,
} from "../lib/http-schemas";
import { enforceActorRate } from "../lib/rate-limit-policy";
import { ok } from "../lib/response";
import {
  serializeDeal,
  serializeExpiredResult,
  serializeOffer,
  serializeRedistributedOffer,
} from "../lib/serializers";
import { offerOutcomeMessage } from "../modules/offers/outcome";
import {
  decideEscalatedOffer,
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
    const batchIds = [...new Set(filtered.map((offer) => offer.batchId))];
    const batchRows = await findBatchesByIds(getDb(), batchIds);
    const batchById = new Map(batchRows.map((batch) => [batch.id, batch]));
    return ok("Daftar penawaran berhasil dimuat.", {
      items: filtered.map((offer) => serializeOffer(offer, batchById.get(offer.batchId))),
    });
  })
  .post("/offers/:id/respond", async ({ request, params, body }) => {
    const actor = await requireRole(request.headers, ["pelelang", "mitra"]);
    const parsed = httpRespondSchema.parse(body);
    const input = sanitizeOfferRespondInput(actor, toRespondInput(parsed));
    const outcome = await respondOffer(
      params.id,
      input,
      actor.role === "mitra" ? (actor.partnerId ?? undefined) : undefined,
      auditContext(request, actor),
    );
    const dealBatch =
      outcome.status === "accepted" ? await findBatch(getDb(), outcome.deal.batchId) : null;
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
      deal: outcome.status === "accepted" ? serializeDeal(outcome.deal, dealBatch) : null,
      next: offerOutcomeMessage(outcome),
      redistributed:
        outcome.status === "rejected" ? serializeRedistributedOffer(outcome.redistributed) : null,
    });
  })
  .post("/offers/:id/approve-negotiation", async ({ request, params, body }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const parsed = httpApproveNegotiationSchema.parse(body);
    const outcome = await decideEscalatedOffer(
      params.id,
      parsed.decision,
      auditContext(request, actor),
    );
    const dealBatch =
      outcome.status === "accepted" ? await findBatch(getDb(), outcome.deal.batchId) : null;
    const message =
      parsed.decision === "accept"
        ? "Keputusan pelelang dicatat: nego disetujui dan transaksi dikunci di harga nego."
        : "Keputusan pelelang dicatat: nego ditolak dan stok dialihkan.";
    return ok(message, {
      offer: { id: outcome.offerId, status: outcome.status },
      deal: outcome.status === "accepted" ? serializeDeal(outcome.deal, dealBatch) : null,
      next: offerOutcomeMessage(outcome),
      redistributed:
        outcome.status === "rejected" ? serializeRedistributedOffer(outcome.redistributed) : null,
    });
  })
  .post("/offers/expire", async ({ request }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    enforceActorRate(actor, "expire");
    const results = await expireOffers(new Date(), auditContext(request, actor));
    return ok("Proses kedaluwarsa penawaran selesai.", {
      items: results.map(serializeExpiredResult),
    });
  })
  .post("/offers/:id/redistribute", async ({ request, params, body }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const parsed = httpRedistributeSchema.parse(body ?? {});
    const manual = parsed.partner_id
      ? {
          partnerId: parsed.partner_id,
          kg: parsed.kg,
          pricePerKg: parsed.price_per_kg,
        }
      : undefined;
    const redistributed = await redistributeOffer(params.id, auditContext(request, actor), manual);
    return ok(
      redistributed
        ? "Stok berhasil dialihkan ke mitra alternatif."
        : "Belum ada mitra alternatif yang memenuhi kapasitas.",
      { redistributed: serializeRedistributedOffer(redistributed) },
    );
  });
