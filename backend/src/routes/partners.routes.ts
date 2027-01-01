import { Elysia } from "elysia";
import { requireAuthAccount, requireRole } from "../lib/auth-guard";
import {
  httpDemandInputSchema,
  httpPartnerInviteSchema,
  httpUpdatePartnerPhoneSchema,
  toDemandInput,
} from "../lib/http-schemas";
import { ok } from "../lib/response";
import {
  serializeDemand,
  serializeDemandBoardRow,
  serializeInvite,
  serializePartner,
  serializePartnerInviteRow,
  serializePartnerSelf,
  serializePublicInvite,
} from "../lib/serializers";
import { listDemandBoard, savePartnerDemand } from "../modules/demand/service";
import {
  acceptPartnerInvite,
  createPartnerInvite,
  getPublicInvite,
  listPartnerInvites,
} from "../modules/partners/invites";
import { getPartnerProfile, listPartners, updatePartnerPhone } from "../modules/partners/service";
import { ForbiddenError, ValidationError } from "../shared/errors";

export const partnersRoutes = new Elysia()
  .get("/partners", async ({ request }) => {
    await requireRole(request.headers, ["pelelang", "mitra"]);
    const items = await listPartners();
    return ok("Daftar mitra berhasil dimuat.", { items: items.map(serializePartner) });
  })
  .get("/partners/me", async ({ request }) => {
    const actor = await requireRole(request.headers, ["mitra"]);
    const profile = await getPartnerProfile(actor.partnerId!);
    return ok("Profil mitra berhasil dimuat.", {
      partner: serializePartnerSelf(profile.partner, profile.phone),
    });
  })
  .patch("/partners/me", async ({ request, body }) => {
    const actor = await requireRole(request.headers, ["mitra"]);
    const parsed = httpUpdatePartnerPhoneSchema.parse(body);
    const updated = await updatePartnerPhone(actor.partnerId!, parsed.phone);
    return ok(
      parsed.phone
        ? "Nomor WhatsApp notifikasi berhasil disimpan."
        : "Nomor WhatsApp notifikasi berhasil dihapus.",
      { partner: serializePartnerSelf(updated.partner, updated.phone) },
    );
  })
  .patch("/partners/:id", async ({ request, params, body }) => {
    await requireRole(request.headers, ["pelelang"]);
    const parsed = httpUpdatePartnerPhoneSchema.parse(body);
    const updated = await updatePartnerPhone(params.id, parsed.phone);
    return ok(
      parsed.phone
        ? "Nomor WhatsApp mitra berhasil disimpan."
        : "Nomor WhatsApp mitra berhasil dihapus.",
      { partner: serializePartnerSelf(updated.partner, updated.phone) },
    );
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
    const actor = await requireRole(request.headers, ["pelelang", "mitra"]);
    const parsed = httpDemandInputSchema.parse(body);
    let targetPartnerId: string;
    if (actor.role === "mitra") {
      if (parsed.partner_id && parsed.partner_id !== actor.partnerId) {
        throw new ForbiddenError(
          "Akses ditolak: mitra hanya dapat mengatur kebutuhannya sendiri.",
          "FORBIDDEN_ROLE",
        );
      }
      targetPartnerId = actor.partnerId!;
    } else {
      if (!parsed.partner_id) {
        throw new ValidationError("partner_id wajib diisi.", "VALIDATION_ERROR", [
          { field: "partner_id", message: "partner_id wajib diisi." },
        ]);
      }
      targetPartnerId = parsed.partner_id;
    }
    const saved = await savePartnerDemand(toDemandInput(parsed, targetPartnerId));
    return ok("Kebutuhan mitra berhasil disimpan.", { demand: serializeDemand(saved) });
  })
  .post("/partners/invites", async ({ request, body }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const parsed = httpPartnerInviteSchema.parse(body);
    const result = await createPartnerInvite(actor, {
      name: parsed.name,
      phone: parsed.phone,
      kind: parsed.kind,
      capacityKg: parsed.capacity_kg,
      grades: parsed.grades,
      basePrice: parsed.base_price,
      ...(parsed.email ? { email: parsed.email } : {}),
      ...(parsed.yesterday_price !== undefined ? { yesterdayPrice: parsed.yesterday_price } : {}),
      ...(parsed.tengkulak_price !== undefined ? { tengkulakPrice: parsed.tengkulak_price } : {}),
    });
    return ok("Mitra ditambahkan dan link undangan dikirim ke WhatsApp mitra.", {
      partner: serializePartner(result.partner),
      invite: serializeInvite(result.invite),
    });
  })
  .get("/partners/invites", async ({ request }) => {
    await requireRole(request.headers, ["pelelang"]);
    const items = await listPartnerInvites();
    return ok("Daftar undangan mitra berhasil dimuat.", {
      items: items.map(serializePartnerInviteRow),
    });
  })
  .get("/invites/:token", async ({ params }) => {
    const invite = await getPublicInvite(params.token);
    return ok("Undangan mitra berhasil dimuat.", serializePublicInvite(invite));
  })
  .post("/invites/:token/accept", async ({ request, params }) => {
    const account = await requireAuthAccount(request.headers);
    const result = await acceptPartnerInvite(params.token, account);
    return ok("Akun berhasil ditautkan ke mitra.", {
      user: {
        id: result.user.id,
        email: result.user.email,
        name: result.user.name,
        role: result.user.role,
        partner_id: result.user.partnerId,
      },
      partner: serializePartner(result.partner),
    });
  });
