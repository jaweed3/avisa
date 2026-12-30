import { getAllocation } from "../modules/allocation/service";
import { getOffer } from "../modules/offers/service";
import { ConflictError, ForbiddenError } from "../shared/errors";
import type { AnyTool, ToolContext } from "./registry";

/** Guardrail di kode, bukan prompt: approval gate, role, kepemilikan offer. */
export async function assertAllowed(
  tool: AnyTool,
  input: Record<string, unknown>,
  ctx: ToolContext,
): Promise<void> {
  if (tool.permission === "pelelang" && ctx.role === "mitra") {
    throw new ForbiddenError(`Tool ${tool.name} hanya untuk pelelang.`);
  }
  if (tool.permission === "pelelang_approved") {
    const allocationId = String(input.allocationId ?? "");
    const alloc = allocationId ? await getAllocation(allocationId) : null;
    if (!alloc || alloc.status !== "approved") {
      throw new ConflictError("Approval gate: alokasi belum di-approve pelelang.");
    }
  }
  if (tool.permission === "partner_own_offer" && ctx.role === "mitra") {
    const offer = await getOffer(String(input.offerId ?? ""));
    if (!offer || offer.partnerId !== ctx.actorId) {
      throw new ForbiddenError("Mitra hanya bisa merespons penawarannya sendiri.");
    }
  }
}
