import { z } from "zod";
import { dailyReport } from "../../modules/reporting/service";
import { defineTool, type AnyTool } from "../registry";
import { obj } from "./schema";

export const reportTools: AnyTool[] = [
  defineTool({
    name: "report.daily",
    description: "Laporan akhir hari: kg, nilai, piutang, penawaran gagal.",
    input: z.object({}),
    parameters: obj({}, []),
    permission: "pelelang",
    sideEffect: "read",
    handler: async () => {
      const r = await dailyReport();
      return `Total ${r.totalKg}kg, terdeal ${r.dealtKg}kg, nilai Rp${r.totalValue}, piutang Rp${r.outstandingReceivable}, expired ${r.expiredOffers}, ditolak ${r.rejectedOffers}.`;
    },
  }),
];
