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
  outstanding?: number;
  payment_status?: string;
  overdue_days?: number;
}

const cookie = (ctx: ToolContext) => ({
  ...(ctx.sessionCookie ? { cookie: ctx.sessionCookie } : {}),
  runId: ctx.runId,
});

const PAYMENT_STATUS_LABEL: Record<string, string> = {
  paid: "lunas",
  outstanding: "belum jatuh tempo",
  overdue: "menunggak",
  cancelled: "dibatalkan",
};

/** Ringkasan satu deal untuk konteks model: uang, sisa piutang, dan status aging. */
function summarizeDeal(deal: DealItem): string {
  const outstanding = deal.outstanding ?? Math.max(0, deal.receivable - deal.paid_amount);
  const status = deal.payment_status
    ? (PAYMENT_STATUS_LABEL[deal.payment_status] ?? deal.payment_status)
    : null;
  const overdue = (deal.overdue_days ?? 0) > 0 ? ` ${deal.overdue_days} hari` : "";
  const aging = status ? `, ${status}${overdue}` : "";
  return `${deal.kg}kg Rp${deal.price_per_kg} piutang Rp${outstanding}${aging} ${deal.status}`;
}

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
      return data.items.map(summarizeDeal).join("; ");
    },
  }),
];
