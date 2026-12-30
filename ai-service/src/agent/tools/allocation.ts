import { z } from "zod";
import { callBackend } from "../backend-client";
import { defineTool, type AnyTool, type ToolContext } from "../registry";
import { obj } from "./schema";

interface AllocationPlanResponse {
  allocation: {
    id: string;
    status: string;
    items: Array<{
      partner_name: string;
      kg: number;
      price_per_kg: number;
      reason: string;
    }>;
  };
}

interface AllocationApprovalResponse {
  allocation: { id: string; status: string; approved_at: string };
  offers: Array<{
    id: string;
    partner_id: string;
    kg: number;
    price_per_kg: number;
    status: string;
  }>;
}

const cookie = (ctx: ToolContext) => (ctx.sessionCookie ? { cookie: ctx.sessionCookie } : {});

export const allocationTools: AnyTool[] = [
  defineTool({
    name: "allocation.plan",
    description:
      "Susun rencana alokasi draft dari batch terkonfirmasi dengan mempertimbangkan kebutuhan dan kapasitas harian mitra, belum terkirim.",
    input: z.object({ batchIds: z.array(z.string()).min(1) }),
    parameters: obj({ batchIds: { type: "array", items: { type: "string" } } }, ["batchIds"]),
    permission: "pelelang",
    sideEffect: "write",
    handler: async (input, ctx) => {
      const data = await callBackend<AllocationPlanResponse>("/api/allocations/plan", {
        method: "POST",
        body: { batch_ids: input.batchIds },
        ...cookie(ctx),
      });
      const items = data.allocation.items
        .map((item) => `${item.partner_name} ${item.kg}kg Rp${item.price_per_kg}`)
        .join(", ");
      return `Rencana ${data.allocation.id} draft: ${items}. Menunggu approval pelelang.`;
    },
  }),
  defineTool({
    name: "allocation.approve",
    description: "Approve rencana alokasi, penawaran langsung terkirim ke mitra.",
    input: z.object({ allocationId: z.string() }),
    parameters: obj({ allocationId: { type: "string" } }, ["allocationId"]),
    permission: "pelelang",
    sideEffect: "external",
    idempotencyKey: (input) => `approve:${input.allocationId}`,
    handler: async (input, ctx) => {
      const data = await callBackend<AllocationApprovalResponse>(
        `/api/allocations/${encodeURIComponent(input.allocationId)}/approve`,
        { method: "POST", ...cookie(ctx) },
      );
      const offers = data.offers
        .map(
          (offer) =>
            `${offer.partner_id} offerId=${offer.id} ${offer.kg}kg Rp${offer.price_per_kg}`,
        )
        .join(", ");
      return `Alokasi ${data.allocation.id} approved, penawaran terkirim ke ${data.offers.length} mitra: ${offers}.`;
    },
  }),
];
