import { Elysia } from "elysia";
import { requireRole } from "../lib/auth-guard";
import { httpDemandInputSchema, toDemandInput } from "../lib/http-schemas";
import { ok } from "../lib/response";
import { serializeDemand, serializeDemandBoardRow, serializePartner } from "../lib/serializers";
import { listDemandBoard, savePartnerDemand } from "../modules/demand/service";
import { listPartners } from "../modules/partners/service";

export const partnersRoutes = new Elysia()
  .get("/partners", async ({ request }) => {
    await requireRole(request.headers, ["pelelang", "mitra"]);
    const items = await listPartners();
    return ok("Daftar mitra berhasil dimuat.", { items: items.map(serializePartner) });
  })
  .get("/demands", async ({ request }) => {
    const actor = await requireRole(request.headers, ["pelelang", "mitra"]);
    const rows = await listDemandBoard();
    const scoped =
      actor.role === "mitra"
        ? rows.filter((row) => row.demand.partnerId === actor.partnerId)
        : rows;
    return ok("Papan kebutuhan mitra berhasil dimuat.", {
      items: scoped.map(serializeDemandBoardRow),
    });
  })
  .post("/demands", async ({ request, body }) => {
    await requireRole(request.headers, ["pelelang"]);
    const parsed = httpDemandInputSchema.parse(body);
    const saved = await savePartnerDemand(toDemandInput(parsed));
    return ok("Kebutuhan mitra berhasil disimpan.", { demand: serializeDemand(saved) });
  });
