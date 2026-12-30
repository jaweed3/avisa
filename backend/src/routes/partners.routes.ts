import { Elysia } from "elysia";
import { requireRole } from "../lib/auth-guard";
import { listDemandBoard, savePartnerDemand } from "../modules/demand/service";
import { listPartners } from "../modules/partners/service";
import { demandInputSchema } from "../shared/schemas";

export const partnersRoutes = new Elysia()
  .get("/partners", async ({ request }) => {
    await requireRole(request.headers, ["pelelang", "mitra"]);
    return listPartners();
  })
  .get("/demands", async ({ request }) => {
    const actor = await requireRole(request.headers, ["pelelang", "mitra"]);
    const items = await listDemandBoard();
    if (actor.role === "mitra") {
      return { items: items.filter((row) => row.demand.partnerId === actor.partnerId) };
    }
    return { items };
  })
  .post("/demands", async ({ request, body }) => {
    await requireRole(request.headers, ["pelelang"]);
    return { demand: await savePartnerDemand(demandInputSchema.parse(body)) };
  });
