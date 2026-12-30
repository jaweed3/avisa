import { z } from "zod";
import { callBackend } from "../backend-client";
import { defineTool, type AnyTool, type ToolContext } from "../registry";
import { obj } from "./schema";

interface DailyReportResponse {
  batches: number;
  total_kg: number;
  dealt_kg: number;
  unallocated_kg: number;
  total_value: number;
  outstanding_receivable: number;
  deals: number;
  expired_offers: number;
  rejected_offers: number;
  absorption_rate_pct: number;
}

const cookie = (ctx: ToolContext) => (ctx.sessionCookie ? { cookie: ctx.sessionCookie } : {});

export const reportTools: AnyTool[] = [
  defineTool({
    name: "report.daily",
    description: "Laporan akhir hari: kg, nilai, piutang, penawaran gagal.",
    input: z.object({}),
    parameters: obj({}, []),
    permission: "pelelang",
    sideEffect: "read",
    handler: async (_input, ctx) => {
      const r = await callBackend<DailyReportResponse>("/api/reports/daily", cookie(ctx));
      return (
        `Total ${r.total_kg}kg, terdeal ${r.dealt_kg}kg, nilai Rp${r.total_value}, ` +
        `piutang Rp${r.outstanding_receivable}, expired ${r.expired_offers}, ditolak ${r.rejected_offers}, ` +
        `serapan ${r.absorption_rate_pct}%.`
      );
    },
  }),
];
