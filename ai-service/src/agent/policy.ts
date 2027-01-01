import { ConflictError, ForbiddenError } from "../shared/errors";
import { callBackend } from "./backend-client";
import type { AnyTool, Permission, ToolContext } from "./registry";

interface AllocationSummary {
  id: string;
  status: string;
}

/**
 * Guardrail kebijakan akses di level ai-service.
 * Verifikasi final approval gate dan kepemilikan offer tetap ditegakkan
 * oleh backend saat tool mengeksekusi request HTTP; di sini hanya penolakan
 * awal supaya model dapat umpan balik jelas sebelum aksi.
 */
export async function assertAllowed(
  tool: AnyTool,
  input: Record<string, unknown>,
  ctx: ToolContext,
): Promise<void> {
  const allowedRoles: Record<Permission, Array<ToolContext["role"]>> = {
    public: ["pelelang", "mitra", "agent"],
    pelelang: ["pelelang"],
    pelelang_approved: ["pelelang"],
    partner_own_offer: ["pelelang", "mitra"],
    mitra: ["mitra"],
    shared: ["pelelang", "mitra"],
  };
  if (!allowedRoles[tool.permission].includes(ctx.role)) {
    throw new ForbiddenError(`Tool ${tool.name} tidak tersedia untuk peran ${ctx.role}.`);
  }
  // Pre-check approval gate: kalau input menyebut allocationId, cek status alokasi
  // dulu. Backend tetap penjaga akhir (409 APPROVAL_GATE_LOCKED).
  if (
    tool.permission === "pelelang_approved" &&
    typeof input.allocationId === "string" &&
    input.allocationId
  ) {
    const allocation = await callBackend<AllocationSummary>(
      `/api/allocations/${encodeURIComponent(input.allocationId)}`,
      {
        ...(ctx.sessionCookie ? { cookie: ctx.sessionCookie } : {}),
        ...(ctx.actorToken ? { actorToken: ctx.actorToken } : {}),
      },
    );
    if (allocation.status !== "approved") {
      throw new ConflictError(
        "Approval gate: alokasi belum di-approve pelelang.",
        "APPROVAL_GATE_LOCKED",
      );
    }
  }
}
