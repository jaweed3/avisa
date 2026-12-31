import { Elysia } from "elysia";
import { auditContext } from "../lib/audit";
import { requireRole } from "../lib/auth-guard";
import {
  httpManualAllocationSchema,
  httpPlanSchema,
  httpReviseLinesSchema,
} from "../lib/http-schemas";
import { ok } from "../lib/response";
import {
  serializeAllocationApproval,
  serializeAllocationDetail,
  serializeAllocationPlan,
  serializeOffer,
} from "../lib/serializers";
import {
  approveAllocation,
  completeAllocation,
  createManualAllocation,
  deleteDraftAllocation,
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
    const actor = await requireRole(request.headers, ["pelelang"]);
    const plan = await planAllocation(
      httpPlanSchema.parse(body).batch_ids,
      auditContext(request, actor),
    );
    set.status = 201;
    return ok("Rencana alokasi draft berhasil disusun.", {
      allocation: serializeAllocationPlan(plan),
    });
  })
  .post("/allocations/manual", async ({ request, body, set }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const parsed = httpManualAllocationSchema.parse(body);
    const created = await createManualAllocation(
      parsed.items.map((item) => ({
        batchId: item.batch_id,
        partnerId: item.partner_id,
        kg: item.kg,
        pricePerKg: item.price_per_kg,
        reason: item.reason,
      })),
      auditContext(request, actor),
    );
    set.status = 201;
    return ok("Draft alokasi manual berhasil disimpan.", {
      allocation: serializeAllocationDetail(created),
    });
  })
  .patch("/allocations/:id/lines", async ({ request, params, body }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const parsed = httpReviseLinesSchema.parse(body);
    const updated = await reviseAllocationLines(
      params.id,
      parsed.items.map((item) => ({
        lineId: item.line_id,
        kg: item.kg,
        pricePerKg: item.price_per_kg,
      })),
      auditContext(request, actor),
    );
    return ok("Revisi rencana alokasi berhasil disimpan.", {
      allocation: serializeAllocationDetail(updated),
    });
  })
  .delete("/allocations/:id", async ({ request, params }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const deleted = await deleteDraftAllocation(params.id, auditContext(request, actor));
    return ok("Draft alokasi berhasil dihapus.", deleted);
  })
  .post("/allocations/:id/approve", async ({ request, params }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const approval = await approveAllocation(params.id, auditContext(request, actor));
    return ok(
      "Alokasi disetujui dan penawaran berhasil diterbitkan.",
      serializeAllocationApproval(approval),
    );
  })
  .post("/allocations/:id/complete", async ({ request, params }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const completed = await completeAllocation(params.id, auditContext(request, actor));
    return ok("Rencana alokasi ditandai selesai.", {
      allocation: serializeAllocationDetail(completed),
    });
  })
  .post("/allocations/:id/offers/send", async ({ request, params }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const offers = await sendOffers(params.id, auditContext(request, actor));
    return ok("Penawaran berhasil dikirim ke mitra.", {
      items: offers.map((offer) => serializeOffer(offer)),
    });
  });
