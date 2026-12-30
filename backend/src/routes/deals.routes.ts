import { Elysia } from "elysia";
import { requireRole } from "../lib/auth-guard";
import { httpSettleSchema } from "../lib/http-schemas";
import { ok } from "../lib/response";
import { serializeDeal, serializeSettledDeal } from "../lib/serializers";
import { listDeals, settleDeal } from "../modules/deals/service";

export const dealsRoutes = new Elysia()
  .get("/deals", async ({ request }) => {
    await requireRole(request.headers, ["pelelang"]);
    const items = await listDeals();
    return ok("Daftar transaksi berhasil dimuat.", { items: items.map(serializeDeal) });
  })
  .post("/deals/:id/settle", async ({ request, params, body }) => {
    await requireRole(request.headers, ["pelelang"]);
    const input = httpSettleSchema.parse(body);
    const deal = await settleDeal(params.id, input.actual_kg, input.paid_amount);
    return ok(
      input.actual_kg === 0
        ? "Transaksi ditutup sebagai batal ambil."
        : "Transaksi berhasil diselesaikan.",
      { deal: serializeSettledDeal(deal) },
    );
  });
