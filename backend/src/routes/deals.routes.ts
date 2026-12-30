import { Elysia } from "elysia";
import { requireRole } from "../lib/auth-guard";
import { listDeals, settleDeal } from "../modules/deals/service";
import { settleSchema } from "../shared/schemas";

export const dealsRoutes = new Elysia()
  .get("/deals", async ({ request }) => {
    await requireRole(request.headers, ["pelelang"]);
    return listDeals();
  })
  .post("/deals/:id/settle", async ({ request, params, body }) => {
    await requireRole(request.headers, ["pelelang"]);
    const input = settleSchema.parse(body);
    return settleDeal(params.id, input.actualKg, input.paidAmount);
  });
