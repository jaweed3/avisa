import { z } from "zod";
import { ConflictError, ForbiddenError } from "../../shared/errors";
import { callBackend } from "../backend-client";
import { defineTool, type AnyTool, type ToolContext } from "../registry";
import { obj } from "./schema";

interface OfferItem {
  id: string;
  partner_id: string;
  allocation_id: string;
  kg: number;
  price_per_kg: number;
  negotiated_price_per_kg: number | null;
  negotiated_kg: number | null;
  status: string;
}

interface RedistributedOffer {
  id: string;
  partner_id: string;
  partner_name: string;
  kg: number;
  price_per_kg: number;
}

interface OfferRespondResponse {
  offer: { id: string; status: string };
  deal: { kg: number; price_per_kg: number; receivable: number } | null;
  next: string;
  redistributed: RedistributedOffer | null;
}

const cookie = (ctx: ToolContext) => (ctx.sessionCookie ? { cookie: ctx.sessionCookie } : {});
const optionalPositive = z.number().positive().optional();

export const offersTools: AnyTool[] = [
  defineTool({
    name: "offers.list",
    description: "Daftar penawaran beserta id, mitra, kilo, harga, dan statusnya.",
    input: z.object({}),
    parameters: obj({}, []),
    permission: "pelelang",
    sideEffect: "read",
    handler: async (_input, ctx) => {
      const data = await callBackend<{ items: OfferItem[] }>("/api/offers", cookie(ctx));
      if (data.items.length === 0) return "Belum ada penawaran.";
      return data.items
        .map(
          (offer) =>
            `${offer.partner_id} offerId=${offer.id} ${offer.kg}kg Rp${offer.price_per_kg} status=${offer.status}`,
        )
        .join("; ");
    },
  }),
  defineTool({
    name: "offers.send",
    description: "Kirim penawaran untuk alokasi yang sudah approved pelelang.",
    input: z.object({ allocationId: z.string() }),
    parameters: obj({ allocationId: { type: "string" } }, ["allocationId"]),
    permission: "pelelang_approved",
    sideEffect: "external",
    idempotencyKey: (input) => `send:${input.allocationId}`,
    handler: async (input, ctx) => {
      if (!input.allocationId) {
        throw new ConflictError("Approval gate: alokasi belum di-approve pelelang.");
      }
      const data = await callBackend<{ items: OfferItem[] }>(
        `/api/allocations/${encodeURIComponent(input.allocationId)}/offers/send`,
        { method: "POST", ...cookie(ctx) },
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
      "Catat respons mitra. accept hanya untuk harga penawaran apa adanya; usul harga lain wajib negotiate. reject untuk menolak. approvedByPelelang hanya untuk run pelelang yang menyetujui nego di luar batas izin.",
    input: z.object({
      offerId: z.string(),
      action: z.enum(["accept", "reject", "negotiate"]),
      pricePerKg: optionalPositive,
      kg: optionalPositive,
      note: z.string().optional(),
      approvedByPelelang: z.boolean().optional(),
    }),
    parameters: obj(
      {
        offerId: { type: "string" },
        action: { type: "string", enum: ["accept", "reject", "negotiate"] },
        pricePerKg: { type: "number" },
        kg: { type: "number" },
        note: { type: "string" },
        approvedByPelelang: { type: "boolean" },
      },
      ["offerId", "action"],
    ),
    permission: "partner_own_offer",
    sideEffect: "write",
    handler: async (input, ctx) => {
      // Klaim izin dari mitra bukan izin: flag approval hanya sah untuk run pelelang.
      if (input.approvedByPelelang && ctx.role !== "pelelang") {
        throw new ForbiddenError("Hanya pelelang yang boleh menyetujui nego di luar batas izin.");
      }
      const data = await callBackend<OfferRespondResponse>(
        `/api/offers/${encodeURIComponent(input.offerId)}/respond`,
        {
          method: "POST",
          body: {
            action: input.action,
            ...(input.pricePerKg !== undefined ? { price_per_kg: input.pricePerKg } : {}),
            ...(input.kg !== undefined ? { kg: input.kg } : {}),
            ...(input.note !== undefined ? { note: input.note } : {}),
            ...(input.approvedByPelelang && ctx.role === "pelelang"
              ? { approved_by_pelelang: true }
              : {}),
          },
          ...cookie(ctx),
        },
      );
      return `Offer ${data.offer.id}: ${data.next}`;
    },
  }),
  defineTool({
    name: "offers.expire",
    description: "Tandai penawaran lewat deadline sebagai expired lalu redistribusi.",
    input: z.object({}),
    parameters: obj({}, []),
    permission: "pelelang",
    sideEffect: "write",
    handler: async (_input, ctx) => {
      const data = await callBackend<{
        items: Array<{ expired_offer_id: string; redistributed: RedistributedOffer | null }>;
      }>("/api/offers/expire", { method: "POST", ...cookie(ctx) });
      if (data.items.length === 0) return "Tidak ada penawaran kedaluwarsa.";
      return data.items
        .map(
          (item) =>
            `Offer ${item.expired_offer_id} expired` +
            (item.redistributed
              ? `, dialihkan ke ${item.redistributed.partner_name} offerId=${item.redistributed.id} ${item.redistributed.kg}kg`
              : ", tanpa pengganti"),
        )
        .join("; ");
    },
  }),
  defineTool({
    name: "offers.redistribute",
    description: "Alihkan jatah penawaran ditolak/kedaluwarsa ke mitra berikutnya.",
    input: z.object({ offerId: z.string() }),
    parameters: obj({ offerId: { type: "string" } }, ["offerId"]),
    permission: "pelelang_approved",
    sideEffect: "external",
    idempotencyKey: (input) => `redistribute:${input.offerId}`,
    handler: async (input, ctx) => {
      const data = await callBackend<{ redistributed: RedistributedOffer | null }>(
        `/api/offers/${encodeURIComponent(input.offerId)}/redistribute`,
        { method: "POST", ...cookie(ctx) },
      );
      const next = data.redistributed;
      return next
        ? `Jatah dialihkan ke ${next.partner_name}, ${next.kg} kg.`
        : "Tidak ada mitra pengganti.";
    },
  }),
];
