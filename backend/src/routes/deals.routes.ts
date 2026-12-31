import { Elysia } from "elysia";
import { auditContext } from "../lib/audit";
import { requireRole } from "../lib/auth-guard";
import { httpCancelDealSchema, httpSettleSchema } from "../lib/http-schemas";
import { ok } from "../lib/response";
import { serializeCancelledDeal, serializeDeal, serializeSettledDeal } from "../lib/serializers";
import { cancelDeal, listDeals, settleDeal } from "../modules/deals/service";

export const dealsRoutes = new Elysia()
  .get("/deals", async ({ request }) => {
    const actor = await requireRole(request.headers, ["pelelang", "mitra"]);
    const partnerId = actor.role === "mitra" ? (actor.partnerId ?? undefined) : undefined;
    const items = await listDeals(partnerId);
    return ok("Daftar transaksi berhasil dimuat.", { items: items.map(serializeDeal) });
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
  .post("/deals/:id/cancel", async ({ request, params, body }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const input = httpCancelDealSchema.parse(body ?? {});
    const deal = await cancelDeal(params.id, input.reason, auditContext(request, actor));
    return ok("Transaksi dibatalkan; stok dan piutang sudah dikoreksi.", {
      deal: serializeCancelledDeal(deal),
    });
  });
