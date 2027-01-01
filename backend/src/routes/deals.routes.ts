import { Elysia } from "elysia";
import { getDb } from "../db/client";
import { findBatchesByIds } from "../db/repo/batches";
import { auditContext } from "../lib/audit";
import { requireRole } from "../lib/auth-guard";
import {
  httpCancelDealSchema,
  httpDealAdjustmentSchema,
  httpPayDealSchema,
  httpSettleSchema,
} from "../lib/http-schemas";
import { ok } from "../lib/response";
import { serializeCancelledDeal, serializeDeal, serializeSettledDeal } from "../lib/serializers";
import {
  cancelDeal,
  listDeals,
  listReceivables,
  payDealOutstanding,
  requestDealAdjustment,
  settleDeal,
} from "../modules/deals/service";

export const dealsRoutes = new Elysia()
  .get("/deals", async ({ request }) => {
    const actor = await requireRole(request.headers, ["pelelang", "mitra"]);
    const partnerId = actor.role === "mitra" ? (actor.partnerId ?? undefined) : undefined;
    const items = await listDeals(partnerId);
    const batchIds = [...new Set(items.map((deal) => deal.batchId))];
    const batchRows = await findBatchesByIds(getDb(), batchIds);
    const batchById = new Map(batchRows.map((batch) => [batch.id, batch]));
    return ok("Daftar transaksi berhasil dimuat.", {
      items: items.map((deal) => serializeDeal(deal, batchById.get(deal.batchId))),
    });
  })
  .get("/deals/receivables", async ({ request, query }) => {
    const actor = await requireRole(request.headers, ["pelelang", "mitra"]);
    const partnerName =
      typeof query.partner_name === "string" && query.partner_name.trim()
        ? query.partner_name.trim()
        : undefined;
    const result = await listReceivables(actor, partnerName);
    return ok(result.message, result);
  })
  .post("/deals/adjustments", async ({ request, body }) => {
    const actor = await requireRole(request.headers, ["pelelang", "mitra"]);
    const input = httpDealAdjustmentSchema.parse(body);
    const result = await requestDealAdjustment(
      actor,
      input,
      new Date(),
      auditContext(request, actor),
    );
    return ok(result.message, result);
  })
  .post("/deals/:id/settle", async ({ request, params, body }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const input = httpSettleSchema.parse(body);
    const deal = await settleDeal(
      params.id,
      input.actual_kg,
      input.paid_amount,
      auditContext(request, actor),
    );
    return ok(
      input.actual_kg === 0
        ? "Transaksi ditutup sebagai batal ambil."
        : "Transaksi berhasil diselesaikan.",
      { deal: serializeSettledDeal(deal) },
    );
  })
  .post("/deals/:id/pay", async ({ request, params, body }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const input = httpPayDealSchema.parse(body);
    const deal = await payDealOutstanding(params.id, input.amount, auditContext(request, actor));
    return ok("Pelunasan berhasil dicatat.", {
      deal: serializeSettledDeal(deal),
    });
  })
  .post("/deals/:id/cancel", async ({ request, params, body }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const input = httpCancelDealSchema.parse(body ?? {});
    const deal = await cancelDeal(params.id, input.reason, auditContext(request, actor));
    return ok("Transaksi dibatalkan; stok dan piutang sudah dikoreksi.", {
      deal: serializeCancelledDeal(deal),
    });
  });
