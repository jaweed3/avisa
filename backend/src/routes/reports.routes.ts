import { Elysia } from "elysia";
import { requireRole } from "../lib/auth-guard";
import { dailyReport } from "../modules/reporting/service";

export const reportsRoutes = new Elysia().get("/reports/daily", async ({ request }) => {
  await requireRole(request.headers, ["pelelang"]);
  return dailyReport();
});
