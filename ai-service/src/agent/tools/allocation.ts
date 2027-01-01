import { z } from "zod";
import { callBackend } from "../backend-client";
import { defineTool, type RegisteredTool } from "../registry";
import { toolRequestOptions } from "./request-context";
import { obj } from "./schema";

const allocationLineSchema = z
  .object({ partner_name: z.string(), kg: z.number(), price_per_kg: z.number() })
  .passthrough();

type AllocationLineItem = z.infer<typeof allocationLineSchema>;

const allocationListResponseSchema = z
  .object({
    items: z.array(
      z
        .object({
          id: z.string(),
          status: z.string(),
          items: z.array(allocationLineSchema),
        })
        .passthrough(),
    ),
  })
  .passthrough();

const allocationPlanResponseSchema = z
  .object({
    allocation: z.object({ id: z.string(), items: z.array(allocationLineSchema) }).passthrough(),
  })
  .passthrough();

function summarizeLines(lines: AllocationLineItem[]): string {
  if (lines.length === 0) return "tanpa baris";
  return lines.map((line) => `${line.partner_name} ${line.kg}kg Rp${line.price_per_kg}`).join(", ");
}

export const allocationTools: RegisteredTool[] = [
  defineTool({
    name: "allocation.list",
    description:
      "Daftar rencana alokasi terbaru beserta id, status (draft/approved), dan barisnya. Pakai ini untuk menemukan allocationId sebelum mengirim penawaran.",
    input: z.object({}).strict(),
    parameters: obj({}, []),
    summary: "Daftar rencana alokasi beserta status dan barisnya.",
    backendEndpoint: "GET /api/allocations",
    permission: "pelelang",
    authority: "agent",
    sideEffect: "read",
    handler: async (_input, ctx) => {
      const data = await callBackend("/api/allocations", {
        ...toolRequestOptions(ctx),
        schema: allocationListResponseSchema,
      });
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
    summary: "Susun usulan rencana alokasi deterministik dengan pembanding harga.",
    backendEndpoint: "POST /api/allocations/plan",
    permission: "pelelang",
    authority: "agent",
    sideEffect: "write",
    handler: async (input, ctx) => {
      const data = await callBackend("/api/allocations/plan", {
        schema: allocationPlanResponseSchema,
        method: "POST",
        body: { batch_ids: input.batchIds },
        ...toolRequestOptions(ctx),
      });
      const items = data.allocation.items
        .map((item) => `${item.partner_name} ${item.kg}kg Rp${item.price_per_kg}`)
        .join(", ");
      return `Rencana ${data.allocation.id} draft: ${items}. Menunggu approval pelelang.`;
    },
  }),
];
