import { ConflictError, ForbiddenError } from "../shared/errors";
import { callBackend } from "./backend-client";
import type { AnyTool, ToolContext } from "./registry";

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
  if (
    (tool.permission === "pelelang" || tool.permission === "pelelang_approved") &&
    ctx.role === "mitra"
  ) {
    throw new ForbiddenError(`Tool ${tool.name} hanya untuk pelelang.`);
  }
  // Tool khusus mitra (request.quote, request.waitlist) fail-closed: hanya role mitra yang
  // lolos, backend tetap penjaga akhir dengan role mitra di endpoint-nya.
  if (tool.permission === "mitra" && ctx.role !== "mitra") {
    throw new ForbiddenError(`Tool ${tool.name} hanya untuk mitra.`);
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
