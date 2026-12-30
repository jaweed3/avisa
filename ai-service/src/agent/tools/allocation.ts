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

const cookie = (ctx: ToolContext) => ({
  ...(ctx.sessionCookie ? { cookie: ctx.sessionCookie } : {}),
  runId: ctx.runId,
});

export const allocationTools: AnyTool[] = [
  defineTool({
    name: "allocation.plan",
    description:
      "Susun rencana alokasi draft dari batch terkonfirmasi dengan mempertimbangkan kebutuhan dan kapasitas harian mitra, belum terkirim.",
    input: z.object({ batchIds: z.array(z.string().min(1).max(64)).min(1).max(50) }).strict(),
    parameters: obj({ batchIds: { type: "array", items: { type: "string" } } }, ["batchIds"]),
    permission: "pelelang",
    authority: "agent",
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
];
