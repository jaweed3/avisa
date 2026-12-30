import { Elysia } from "elysia";
import { requireRole } from "../lib/auth-guard";
import { httpPlanSchema } from "../lib/http-schemas";
import { ok } from "../lib/response";
import {
  serializeAllocationApproval,
  serializeAllocationDetail,
  serializeAllocationPlan,
} from "../lib/serializers";
import {
  approveAllocation,
  getAllocation,
  listAllocations,
  planAllocation,
} from "../modules/allocation/service";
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
  .post("/allocations/:id/approve", async ({ request, params }) => {
    await requireRole(request.headers, ["pelelang"]);
    const approval = await approveAllocation(params.id);
    return ok(
      "Alokasi disetujui dan penawaran berhasil diterbitkan.",
      serializeAllocationApproval(approval),
    );
  });
