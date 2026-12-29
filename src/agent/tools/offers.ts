import { z } from "zod";
import { offerOutcomeMessage } from "../../modules/offers/outcome";
import {
  expireOffers,
  listOffers,
  redistributeOffer,
  respondOffer,
  sendOffers,
} from "../../modules/offers/service";
import { listPartners } from "../../modules/partners/service";
import { respondSchema } from "../../shared/schemas";
import { defineTool, type AnyTool } from "../registry";
import { obj } from "./schema";

export const offersTools: AnyTool[] = [
  defineTool({
    name: "offers.send",
    description: "Kirim penawaran untuk alokasi yang sudah approved.",
    input: z.object({ allocationId: z.string() }),
    parameters: obj({ allocationId: { type: "string" } }, ["allocationId"]),
    permission: "pelelang_approved",
    sideEffect: "external",
    idempotencyKey: (input) => `send:${input.allocationId}`,
    handler: async (input) => {
      const sent = await sendOffers(input.allocationId);
      return `${sent.length} penawaran terkirim.`;
    },
  }),
  defineTool({
    name: "offers.respond",
    description:
      "Catat respons mitra. accept hanya untuk harga penawaran apa adanya; usul harga lain wajib negotiate. reject untuk menolak.",
    input: z.object({ offerId: z.string() }).merge(respondSchema),
    parameters: obj(
      {
        offerId: { type: "string" },
        action: { type: "string", enum: ["accept", "reject", "negotiate"] },
        pricePerKg: { type: ["number", "null"] },
        kg: { type: ["number", "null"] },
        approvedByPelelang: { type: "boolean" },
      },
      ["offerId", "action"],
    ),
    permission: "partner_own_offer",
    sideEffect: "write",
    handler: async (input, ctx) => {
      const outcome = await respondOffer(
        input.offerId,
        {
          action: input.action,
          pricePerKg: input.pricePerKg ?? undefined,
          kg: input.kg ?? undefined,
          note: input.note ?? undefined,
          approvedByPelelang: input.approvedByPelelang,
        },
        ctx.role === "mitra" ? ctx.actorId : undefined,
      );
      return `Offer ${input.offerId}: ${offerOutcomeMessage(outcome)}`;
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
    handler: async (input) => {
      const next = await redistributeOffer(input.offerId);
      return next
        ? `Jatah dialihkan ke ${next.partnerName}, ${next.kg} kg.`
        : "Tidak ada mitra pengganti.";
    },
  }),
  defineTool({
    name: "offers.expire",
    description: "Tandai penawaran lewat deadline sebagai expired lalu redistribusi.",
    input: z.object({}),
    parameters: obj({}, []),
    permission: "pelelang",
    sideEffect: "write",
    handler: async () => {
      const results = await expireOffers();
      return results.length
        ? results
            .map(
              (r) =>
                `Offer ${r.expired} expired${r.redistributed ? `, dialihkan ke ${r.redistributed.partnerName} offerId=${r.redistributed.id} ${r.redistributed.kg}kg` : ", tanpa pengganti"}.`,
            )
            .join(" ")
        : "Tidak ada penawaran kedaluwarsa.";
    },
  }),
  defineTool({
    name: "offers.list",
    description: "Daftar penawaran beserta id, mitra, kilo, harga, dan statusnya.",
    input: z.object({}),
    parameters: obj({}, []),
    permission: "pelelang",
    sideEffect: "read",
    handler: async () => {
      const [rows, partnerRows] = await Promise.all([listOffers(), listPartners()]);
      const name = (id: string) => partnerRows.find((p) => p.id === id)?.name ?? id;
      return rows.length
        ? rows
            .map(
              (o) =>
                `${name(o.partnerId)} offerId=${o.id} ${o.kg}kg Rp${o.pricePerKg} status=${o.status}`,
            )
            .join("; ")
        : "Belum ada penawaran.";
    },
  }),
];
