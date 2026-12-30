import { Elysia } from "elysia";
import { requireRole } from "../lib/auth-guard";
import {
  approveAllocation,
  getAllocation,
  listAllocations,
  planAllocation,
} from "../modules/allocation/service";
import { NotFoundError } from "../shared/errors";
import { planSchema } from "../shared/schemas";

export const allocationsRoutes = new Elysia()
  .get("/allocations", async ({ request }) => {
    await requireRole(request.headers, ["pelelang"]);
    return { items: await listAllocations() };
  })
  .get("/allocations/:id", async ({ request, params }) => {
    await requireRole(request.headers, ["pelelang"]);
    const allocation = await getAllocation(params.id);
    if (!allocation) throw new NotFoundError("Alokasi tidak ditemukan.");
    return { allocation };
  })
  .post("/allocations/plan", async ({ request, body }) => {
    await requireRole(request.headers, ["pelelang"]);
    return { allocation: await planAllocation(planSchema.parse(body).batchIds) };
  })
  .post("/allocations/:id/approve", async ({ request, params }) => {
    await requireRole(request.headers, ["pelelang"]);
    return approveAllocation(params.id);
  });
