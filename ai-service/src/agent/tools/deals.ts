import { z } from "zod";
import { callBackend } from "../backend-client";
import { defineTool, type AnyTool, type ToolContext } from "../registry";
import { obj } from "./schema";

interface DealItem {
  id: string;
  partner_id: string;
  kg: number;
  actual_kg: number | null;
  price_per_kg: number;
  receivable: number;
  paid_amount: number;
  status: string;
}

const cookie = (ctx: ToolContext) => ({
  ...(ctx.sessionCookie ? { cookie: ctx.sessionCookie } : {}),
  runId: ctx.runId,
});

export const dealsTools: AnyTool[] = [
  defineTool({
    name: "deals.list",
    description: "Daftar deal terkunci dan piutang.",
    input: z.object({}).strict(),
    parameters: obj({}, []),
    permission: "pelelang",
    authority: "agent",
    sideEffect: "read",
    handler: async (_input, ctx) => {
      const data = await callBackend<{ items: DealItem[] }>("/api/deals", cookie(ctx));
      if (data.items.length === 0) return "Belum ada deal.";
      return data.items
        .map(
          (deal) =>
            `${deal.kg}kg Rp${deal.price_per_kg} piutang Rp${deal.receivable} ${deal.status}`,
        )
        .join("; ");
    },
  }),
];
