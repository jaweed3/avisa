import { z } from "zod";
import { listDeals, settleDeal } from "../../modules/deals/service";
import { defineTool, type AnyTool } from "../registry";
import { obj } from "./schema";

export const dealsTools: AnyTool[] = [
  defineTool({
    name: "deals.list",
    description: "Daftar deal terkunci dan piutang.",
    input: z.object({}),
    parameters: obj({}, []),
    permission: "pelelang",
    sideEffect: "read",
    handler: async () => {
      const rows = await listDeals();
      return rows.length
        ? rows
            .map((d) => `${d.kg}kg Rp${d.pricePerKg} piutang Rp${d.receivable} ${d.status}`)
            .join("; ")
        : "Belum ada deal.";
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
    handler: async (input) => {
      const deal = await settleDeal(input.dealId, input.actualKg, input.paidAmount ?? 0);
      return `Deal settled, piutang Rp${deal.receivable}, sisa Rp${deal.outstanding}.`;
    },
  }),
];
