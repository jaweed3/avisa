import { z } from "zod";
import { ConflictError } from "../../shared/errors";
import { callBackend } from "../backend-client";
import { defineTool, type RegisteredTool } from "../registry";
import { toolRequestOptions } from "./request-context";
import { obj } from "./schema";

const offerItemSchema = z
  .object({
    id: z.string(),
    partner_id: z.string(),
    batch_id: z.string(),
    kg: z.number(),
    price_per_kg: z.number(),
    status: z.string(),
  })
  .passthrough();

type OfferItem = z.infer<typeof offerItemSchema>;

const redistributedOfferSchema = z
  .object({
    id: z.string(),
    partner_name: z.string(),
    kg: z.number(),
  })
  .passthrough();

const offersListResponseSchema = z.object({ items: z.array(offerItemSchema) }).passthrough();

const offerRespondResponseSchema = z
  .object({
    offer: z.object({ id: z.string() }).passthrough(),
    next: z.string(),
  })
  .passthrough();

const offersExpireResponseSchema = z
  .object({
    items: z.array(
      z
        .object({
          expired_offer_id: z.string(),
          redistributed: redistributedOfferSchema.nullable(),
        })
        .passthrough(),
    ),
  })
  .passthrough();

const offersRedistributeResponseSchema = z
  .object({ redistributed: redistributedOfferSchema.nullable() })
  .passthrough();

/**
 * Tandai offer aktif yang merupakan alihan: batch dan kilo sama dengan
 * offer expired/rejected di batch yang sama. Tanpa tanda ini agent tidak
 * bisa membedakan alihan dari penawaran biasa, apalagi kalau scheduler
 * yang membuat alihannya.
 */
function formatOffers(items: OfferItem[]): string {
  const dead = items.filter((o) => o.status === "expired" || o.status === "rejected");
  return items
    .map((offer) => {
      const from =
        offer.status === "sent"
          ? dead.find((d) => d.batch_id === offer.batch_id && d.kg === offer.kg)
          : undefined;
      return (
        `${offer.partner_id} offerId=${offer.id} ${offer.kg}kg Rp${offer.price_per_kg} status=${offer.status}` +
        (from ? ` (alihan dari ${from.partner_id} offerId=${from.id})` : "")
      );
    })
    .join("; ");
}

const optionalPositive = z.number().positive().max(1_000_000_000).optional();

export const offersTools: RegisteredTool[] = [
  defineTool({
    name: "offers.list",
    description:
      "Daftar penawaran beserta id, mitra, kilo, harga, dan statusnya. Mitra hanya melihat penawarannya sendiri.",
    input: z.object({}).strict(),
    parameters: obj({}, []),
    summary: "Daftar penawaran beserta status tanggapan mitra.",
    backendEndpoint: "GET /api/offers",
    permission: "shared",
    authority: "agent",
    sideEffect: "read",
    handler: async (_input, ctx) => {
      const data = await callBackend("/api/offers", {
        ...toolRequestOptions(ctx),
        schema: offersListResponseSchema,
      });
      if (data.items.length === 0) return "Belum ada penawaran.";
      return formatOffers(data.items);
    },
  }),
  defineTool({
    name: "offers.send",
    description: "Kirim penawaran untuk alokasi yang sudah approved pelelang.",
    input: z.object({ allocationId: z.string().min(1).max(64) }).strict(),
    parameters: obj({ allocationId: { type: "string" } }, ["allocationId"]),
    summary: "Kirim penawaran ke mitra (wajib alokasi sudah approved).",
    backendEndpoint: "POST /api/allocations/{id}/offers/send",
    permission: "pelelang_approved",
    authority: "agent",
    sideEffect: "external",
    idempotencyKey: (input) => `send:${input.allocationId}`,
    handler: async (input, ctx) => {
      if (!input.allocationId) {
        throw new ConflictError("Approval gate: alokasi belum di-approve pelelang.");
      }
      const data = await callBackend(
        `/api/allocations/${encodeURIComponent(input.allocationId)}/offers/send`,
        { method: "POST", ...toolRequestOptions(ctx), schema: offersListResponseSchema },
      );
      const offers = data.items
        .map(
          (offer) =>
            `${offer.partner_id} offerId=${offer.id} ${offer.kg}kg Rp${offer.price_per_kg}`,
        )
        .join(", ");
      return `${data.items.length} penawaran terkirim: ${offers}.`;
    },
  }),
  defineTool({
    name: "offers.respond",
    description:
      "Catat respons mitra. accept hanya untuk harga penawaran apa adanya; usul harga lain wajib negotiate. reject untuk menolak. Di luar batas izin, nego naik ke keputusan pelelang (bukan tool agent).",
    input: z
      .object({
        offerId: z.string().min(1).max(64),
        action: z.enum(["accept", "reject", "negotiate"]),
        pricePerKg: optionalPositive,
        kg: optionalPositive,
        note: z.string().max(300).optional(),
      })
      .strict(),
    parameters: obj(
      {
        offerId: { type: "string" },
        action: { type: "string", enum: ["accept", "reject", "negotiate"] },
        pricePerKg: { type: "number" },
        kg: { type: "number" },
        note: { type: "string" },
      },
      ["offerId", "action"],
    ),
    summary: "Catat respons terima/tolak/nego mitra.",
    backendEndpoint: "POST /api/offers/{id}/respond",
    permission: "partner_own_offer",
    authority: "agent",
    sideEffect: "write",
    handler: async (input, ctx) => {
      const data = await callBackend(`/api/offers/${encodeURIComponent(input.offerId)}/respond`, {
        schema: offerRespondResponseSchema,
        method: "POST",
        body: {
          action: input.action,
          ...(input.pricePerKg !== undefined ? { price_per_kg: input.pricePerKg } : {}),
          ...(input.kg !== undefined ? { kg: input.kg } : {}),
          ...(input.note !== undefined ? { note: input.note } : {}),
        },
        ...toolRequestOptions(ctx),
      });
      return `Offer ${data.offer.id}: ${data.next}`;
    },
  }),
  defineTool({
    name: "offers.expire",
    description:
      "Tandai penawaran lewat deadline sebagai expired lalu redistribusi. Output selalu menyertakan penawaran aktif sesudahnya, termasuk alihan yang dibuat scheduler.",
    input: z.object({}).strict(),
    parameters: obj({}, []),
    summary: "Tandai penawaran lewat batas waktu dan alihkan stok.",
    backendEndpoint: "POST /api/offers/expire",
    permission: "pelelang",
    authority: "agent",
    sideEffect: "write",
    handler: async (_input, ctx) => {
      const data = await callBackend("/api/offers/expire", {
        method: "POST",
        ...toolRequestOptions(ctx),
        schema: offersExpireResponseSchema,
      });
      const expired =
        data.items.length === 0
          ? "Tidak ada penawaran kedaluwarsa baru (mungkin scheduler sudah memprosesnya)."
          : data.items
              .map(
                (item) =>
                  `Offer ${item.expired_offer_id} expired` +
                  (item.redistributed
                    ? `, dialihkan ke ${item.redistributed.partner_name} offerId=${item.redistributed.id} ${item.redistributed.kg}kg`
                    : ", tanpa pengganti"),
              )
              .join("; ");
      // Selalu sertakan offer aktif sesudah expire: kalau scheduler yang
      // expire duluan, agent tetap langsung melihat offer alihannya.
      const active = await callBackend("/api/offers", {
        ...toolRequestOptions(ctx),
        schema: offersListResponseSchema,
      });
      const sent = active.items.filter((offer) => offer.status === "sent");
      if (sent.length === 0) return `${expired} Tidak ada penawaran aktif.`;
      const dead = active.items.filter(
        (offer) => offer.status === "expired" || offer.status === "rejected",
      );
      const list = formatOffers([...sent, ...dead])
        .split("; ")
        .filter((line) => line.includes("status=sent"))
        .join("; ");
      return `${expired} Penawaran aktif sekarang: ${list}.`;
    },
  }),
  defineTool({
    name: "offers.redistribute",
    description: "Alihkan jatah penawaran ditolak/kedaluwarsa ke mitra berikutnya.",
    input: z.object({ offerId: z.string().min(1).max(64) }).strict(),
    parameters: obj({ offerId: { type: "string" } }, ["offerId"]),
    summary: "Alihkan stok dari offer ditolak/kedaluwarsa ke mitra alternatif.",
    backendEndpoint: "POST /api/offers/{id}/redistribute",
    permission: "pelelang_approved",
    authority: "agent",
    sideEffect: "external",
    idempotencyKey: (input) => `redistribute:${input.offerId}`,
    handler: async (input, ctx) => {
      const data = await callBackend(
        `/api/offers/${encodeURIComponent(input.offerId)}/redistribute`,
        {
          method: "POST",
          ...toolRequestOptions(ctx),
          schema: offersRedistributeResponseSchema,
        },
      );
      const next = data.redistributed;
      return next
        ? `Jatah dialihkan ke ${next.partner_name}, ${next.kg} kg.`
        : "Tidak ada mitra pengganti.";
    },
  }),
];
