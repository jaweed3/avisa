import { Elysia } from "elysia";
import { agentRoutes } from "./agent.routes";
import { allocationsRoutes } from "./allocations.routes";
import { batchesRoutes } from "./batches.routes";
import { dealsRoutes } from "./deals.routes";
import { healthRoutes } from "./health.routes";
import { offersRoutes } from "./offers.routes";
import { partnersRoutes } from "./partners.routes";
import { reportsRoutes } from "./reports.routes";

export const apiRoutes = new Elysia({ prefix: "/api" })
  .use(healthRoutes)
  .use(partnersRoutes)
  .use(batchesRoutes)
  .use(allocationsRoutes)
  .use(offersRoutes)
  .use(dealsRoutes)
  .use(reportsRoutes)
  .use(agentRoutes);
