import { z } from "zod";
import { callBackend } from "../backend-client";
import { defineTool, type AnyTool, type ToolContext } from "../registry";
import { obj } from "./schema";

interface AllocationLineItem {
  partner_name: string;
  kg: number;
  price_per_kg: number;
  reason: string;
}

interface AllocationItem {
  id: string;
  status: string;
  created_at: string | null;
  approved_at: string | null;
  items: AllocationLineItem[];
}

interface AllocationPlanResponse {
  allocation: {
    id: string;
    status: string;
    items: AllocationLineItem[];
  };
}

const cookie = (ctx: ToolContext) => ({
  ...(ctx.sessionCookie ? { cookie: ctx.sessionCookie } : {}),
  runId: ctx.runId,
});

function summarizeLines(lines: AllocationLineItem[]): string {
  if (lines.length === 0) return "tanpa baris";
  return lines.map((line) => `${line.partner_name} ${line.kg}kg Rp${line.price_per_kg}`).join(", ");
}

export const allocationTools: AnyTool[] = [
  defineTool({
    name: "allocation.list",
    description:
      "Daftar rencana alokasi terbaru beserta id, status (draft/approved), dan barisnya. Pakai ini untuk menemukan allocationId sebelum mengirim penawaran.",
    input: z.object({}).strict(),
    parameters: obj({}, []),
    permission: "pelelang",
    authority: "agent",
    sideEffect: "read",
    handler: async (_input, ctx) => {
      const data = await callBackend<{ items: AllocationItem[] }>("/api/allocations", cookie(ctx));
      if (data.items.length === 0) return "Belum ada rencana alokasi.";
      return data.items
        .map(
          (allocation) =>
            `allocationId=${allocation.id} status=${allocation.status} baris=[${summarizeLines(allocation.items)}]`,
        )
        .join("; ");
    },
  }),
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
