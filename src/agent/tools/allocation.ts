import { z } from "zod";
import { approveAllocation, planAllocation } from "../../modules/allocation/service";
import { defineTool, type AnyTool } from "../registry";
import { obj } from "./schema";

export const allocationTools: AnyTool[] = [
  defineTool({
    name: "allocation.plan",
    description:
      "Susun rencana alokasi draft dari batch terkonfirmasi dengan mempertimbangkan kebutuhan dan kapasitas harian mitra, belum terkirim.",
    input: z.object({ batchIds: z.array(z.string()).min(1) }),
    parameters: obj({ batchIds: { type: "array", items: { type: "string" } } }, ["batchIds"]),
    permission: "pelelang",
    sideEffect: "write",
    handler: async (input) => {
      const plan = await planAllocation(input.batchIds);
      return `Rencana ${plan.id} draft: ${plan.items.map((i) => `${i.partnerName} ${i.kg}kg Rp${i.pricePerKg}`).join(", ")}. Menunggu approval pelelang.`;
    },
  }),
  defineTool({
    name: "allocation.approve",
    description: "Approve rencana alokasi, penawaran langsung terkirim ke mitra.",
    input: z.object({ allocationId: z.string() }),
    parameters: obj({ allocationId: { type: "string" } }, ["allocationId"]),
    permission: "pelelang",
    sideEffect: "external",
    idempotencyKey: (input) => `approve:${input.allocationId}`,
    handler: async (input) => {
      const result = await approveAllocation(input.allocationId);
      return `Alokasi ${result.id} approved, penawaran terkirim (outbox simulasi WhatsApp): ${result.offers.map((o) => `${o.partnerId} offerId=${o.id} ${o.kg}kg Rp${o.pricePerKg}`).join(", ")}.`;
    },
  }),
];
