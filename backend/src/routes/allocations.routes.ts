import { Elysia } from "elysia";
import { requireRole } from "../lib/auth-guard";
import { httpPlanSchema, httpReviseLinesSchema } from "../lib/http-schemas";
import { ok } from "../lib/response";
import {
  serializeAllocationApproval,
  serializeAllocationDetail,
  serializeAllocationPlan,
  serializeOffer,
} from "../lib/serializers";
import {
  approveAllocation,
  getAllocation,
  listAllocations,
  planAllocation,
  reviseAllocationLines,
} from "../modules/allocation/service";
import { sendOffers } from "../modules/offers/service";
import { NotFoundError } from "../shared/errors";

export const allocationsRoutes = new Elysia()
  .get("/allocations", async ({ request }) => {
    await requireRole(request.headers, ["pelelang"]);
    const items = await listAllocations();
    return ok("Daftar rencana alokasi berhasil dimuat.", {
      items: items.map(serializeAllocationDetail),
    });
  })
  .get("/allocations/:id", async ({ request, params }) => {
    await requireRole(request.headers, ["pelelang"]);
    const allocation = await getAllocation(params.id);
    if (!allocation) throw new NotFoundError("Alokasi tidak ditemukan.", "ALLOCATION_NOT_FOUND");
    return ok("Detail alokasi berhasil dimuat.", {
      allocation: serializeAllocationDetail(allocation),
    });
  })
  .post("/allocations/plan", async ({ request, body, set }) => {
    await requireRole(request.headers, ["pelelang"]);
    const plan = await planAllocation(httpPlanSchema.parse(body).batch_ids);
    set.status = 201;
    return ok("Rencana alokasi draft berhasil disusun.", {
      allocation: serializeAllocationPlan(plan),
    });
  })
  .patch("/allocations/:id/lines", async ({ request, params, body }) => {
    await requireRole(request.headers, ["pelelang"]);
    const parsed = httpReviseLinesSchema.parse(body);
    const updated = await reviseAllocationLines(
      params.id,
      parsed.items.map((item) => ({
        lineId: item.line_id,
        kg: item.kg,
        pricePerKg: item.price_per_kg,
      })),
    );
    return ok("Revisi rencana alokasi berhasil disimpan.", {
      allocation: serializeAllocationDetail(updated),
    });
  })
  .post("/allocations/:id/approve", async ({ request, params }) => {
    await requireRole(request.headers, ["pelelang"]);
    const approval = await approveAllocation(params.id);
    return ok(
      "Alokasi disetujui dan penawaran berhasil diterbitkan.",
      serializeAllocationApproval(approval),
    );
  })
  .post("/allocations/:id/offers/send", async ({ request, params }) => {
    await requireRole(request.headers, ["pelelang"]);
    const offers = await sendOffers(params.id);
    return ok("Penawaran berhasil dikirim ke mitra.", { items: offers.map(serializeOffer) });
  });
