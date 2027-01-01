import { z } from "zod";
import { callBackend } from "../backend-client";
import { defineTool, type RegisteredTool } from "../registry";
import { toolRequestOptions } from "./request-context";
import { obj } from "./schema";

const dailyReportResponseSchema = z
  .object({
    total_kg: z.number(),
    dealt_kg: z.number(),
    total_value: z.number(),
    outstanding_receivable: z.number(),
    expired_offers: z.number(),
    rejected_offers: z.number(),
    absorption_rate_pct: z.number(),
    failed_batches: z.array(
      z
        .object({
          species: z.string(),
          grade: z.string(),
          kg: z.number(),
          unallocated_kg: z.number(),
          reason: z.string(),
        })
        .passthrough(),
    ),
  })
  .passthrough();

export const reportTools: RegisteredTool[] = [
  defineTool({
    name: "report.daily",
    description: "Laporan akhir hari: kg, nilai, piutang, penawaran gagal.",
    input: z.object({}).strict(),
    parameters: obj({}, []),
    summary: "Ringkasan KPI harian.",
    backendEndpoint: "GET /api/reports/daily",
    permission: "pelelang",
    sideEffect: "read",
    handler: async (_input, ctx) => {
      const r = await callBackend("/api/reports/daily", {
        ...toolRequestOptions(ctx),
        schema: dailyReportResponseSchema,
      });
      const failed = r.failed_batches.length
        ? ` Batch gagal: ${r.failed_batches
            .map(
              (batch) =>
                `${batch.species} ${batch.grade} ${batch.kg}kg sisa ${batch.unallocated_kg}kg (${batch.reason})`,
            )
            .join("; ")}.`
        : "";
      return (
        `Total ${r.total_kg}kg, terdeal ${r.dealt_kg}kg, nilai Rp${r.total_value}, ` +
        `piutang Rp${r.outstanding_receivable}, expired ${r.expired_offers}, ditolak ${r.rejected_offers}, ` +
        `serapan ${r.absorption_rate_pct}%.${failed}`
      );
    },
  }),
];
