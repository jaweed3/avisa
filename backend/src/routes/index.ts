import { Elysia } from "elysia";
import { getDb } from "../db/client";
import { findIdempotencyKey, saveIdempotencyKey } from "../db/repo/idempotency";
import { ConflictError } from "../shared/errors";
import { agentRoutes } from "./agent.routes";
import { allocationsRoutes } from "./allocations.routes";
import { batchesRoutes } from "./batches.routes";
import { dealsRoutes } from "./deals.routes";
import { decisionsRoutes } from "./decisions.routes";
import { guideRoutes } from "./guide.routes";
import { healthRoutes } from "./health.routes";
import { initiativeRoutes } from "./initiative.routes";
import { offersRoutes } from "./offers.routes";
import { partnersRoutes } from "./partners.routes";
import { reportsRoutes } from "./reports.routes";
import { requestsRoutes } from "./requests.routes";
import { waRoutes } from "./wa.routes";

const MUTATING = new Set(["POST", "PATCH", "PUT", "DELETE"]);

/**
 * Idempotency-Key HTTP opsional untuk request mutasi: respons sukses pertama
 * disimpan per key, request ulang dengan key sama mengembalikan respons itu
 * (tidak menjalankan aksi dua kali). Key yang dipakai untuk route berbeda → 409.
 */
export const apiRoutes = new Elysia({ prefix: "/api" })
  .onBeforeHandle(async ({ request, set }) => {
    if (!MUTATING.has(request.method)) return;
    const key = request.headers.get("idempotency-key");
    if (!key || key.length > 120) return;
    const route = new URL(request.url).pathname;
    const cached = await findIdempotencyKey(getDb(), key);
    if (!cached) return;
    if (cached.method !== request.method || cached.route !== route) {
      throw new ConflictError(
        "Idempotency-Key sudah dipakai untuk request yang berbeda.",
        "IDEMPOTENCY_CONFLICT",
      );
    }
    set.status = cached.status;
    return cached.response;
  })
  .onAfterHandle(async ({ request, responseValue, set }) => {
    if (!MUTATING.has(request.method)) return;
    const key = request.headers.get("idempotency-key");
    if (!key || key.length > 120) return;
    const status = typeof set.status === "number" ? set.status : 200;
    if (status < 200 || status >= 300) return;
    const route = new URL(request.url).pathname;
    try {
      await saveIdempotencyKey(getDb(), {
        key,
        route,
        method: request.method,
        status,
        response: responseValue,
      });
    } catch {
      // Key sudah disimpan request paralel lain: respons pertama yang menang.
    }
  })
  .use(healthRoutes)
  .use(partnersRoutes)
  .use(batchesRoutes)
  .use(allocationsRoutes)
  .use(offersRoutes)
  .use(dealsRoutes)
  .use(reportsRoutes)
  .use(requestsRoutes)
  .use(decisionsRoutes)
  .use(initiativeRoutes)
  .use(agentRoutes)
  .use(guideRoutes)
  .use(waRoutes);
