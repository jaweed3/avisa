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

interface SettledDealResponse {
  deal: DealItem & { outstanding: number };
}

interface CancelledDealResponse {
  deal: DealItem & { outstanding: number };
}

const cookie = (ctx: ToolContext) => (ctx.sessionCookie ? { cookie: ctx.sessionCookie } : {});

export const dealsTools: AnyTool[] = [
  defineTool({
    name: "deals.list",
    description: "Daftar deal terkunci dan piutang.",
    input: z.object({}),
    parameters: obj({}, []),
    permission: "pelelang",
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
  defineTool({
    name: "deals.settle",
    description: "Selesaikan deal dengan kilo timbang asli dan pembayaran.",
    input: z.object({
      dealId: z.string(),
      actualKg: z.number().nonnegative(),
      paidAmount: z.number().nonnegative().default(0),
    }),
    parameters: obj(
      { dealId: { type: "string" }, actualKg: { type: "number" }, paidAmount: { type: "number" } },
      ["dealId", "actualKg"],
    ),
    permission: "pelelang",
    sideEffect: "write",
    handler: async (input, ctx) => {
      const data = await callBackend<SettledDealResponse>(
        `/api/deals/${encodeURIComponent(input.dealId)}/settle`,
        {
          method: "POST",
          body: { actual_kg: input.actualKg, paid_amount: input.paidAmount ?? 0 },
          ...cookie(ctx),
        },
      );
      return `Deal settled, piutang Rp${data.deal.receivable}, sisa Rp${data.deal.outstanding}.`;
    },
  }),
  defineTool({
    name: "deals.cancel",
    description:
      "Batalkan deal terkunci karena mitra tidak jadi ambil: stok dilepas, piutang dikoreksi jadi nol, mitra dikabari.",
    input: z.object({ dealId: z.string(), reason: z.string().optional() }),
    parameters: obj({ dealId: { type: "string" }, reason: { type: "string" } }, ["dealId"]),
    permission: "pelelang",
    sideEffect: "write",
    handler: async (input, ctx) => {
      const data = await callBackend<CancelledDealResponse>(
        `/api/deals/${encodeURIComponent(input.dealId)}/cancel`,
        {
          method: "POST",
          body: input.reason ? { reason: input.reason } : {},
          ...cookie(ctx),
        },
      );
      return `Deal ${data.deal.id} dibatalkan, stok ${data.deal.kg} kg dilepas, piutang Rp${data.deal.receivable}.`;
    },
  }),
];
