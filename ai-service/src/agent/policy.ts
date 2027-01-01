import { z } from "zod";
import { ConflictError, ForbiddenError } from "../shared/errors";
import { callBackend } from "./backend-client";
import { isRoleAllowed, type RegisteredTool, type ToolContext, type ToolInput } from "./registry";

const allocationSummarySchema = z.object({ id: z.string(), status: z.string() }).passthrough();

/**
 * Guardrail kebijakan akses di level ai-service, fail-closed: apa pun yang
 * tidak jelas izinnya ditolak di sini sebelum handler jalan. Verifikasi
 * final approval gate dan kepemilikan offer tetap ditegakkan backend saat
 * tool mengeksekusi request HTTP; di sini penolakan awal supaya model
 * dapat umpan balik jelas sebelum aksi.
 *
 * Policy tidak mem-parse input: input sudah divalidasi skema tool di loop,
 * policy hanya membaca field yang menentukan izin.
 */
export async function assertAllowed(
  tool: RegisteredTool,
  input: ToolInput,
  ctx: ToolContext,
): Promise<void> {
  // Keputusan manusia tidak pernah dijalankan agent, siapa pun pemanggilnya.
  if (tool.authority !== "agent") {
    throw new ForbiddenError(
      `Tool ${tool.name} adalah keputusan manusia, bukan wewenang agent.`,
      "HUMAN_ONLY_TOOL",
    );
  }
  if (!isRoleAllowed(tool.permission, ctx.role)) {
    throw new ForbiddenError(`Tool ${tool.name} tidak tersedia untuk peran ${ctx.role}.`);
  }
  if (tool.permission !== "pelelang_approved") return;

  // Pre-check approval gate: kalau input menyebut allocationId, cek status
  // alokasi dulu. Backend tetap penjaga akhir (409 APPROVAL_GATE_LOCKED).
  // Tool pelelang_approved tanpa allocationId (mis. offers.redistribute
  // menyebut offerId) tidak bisa di-pre-check di sini; backend yang menjaga.
  const allocationId = input.allocationId;
  if (allocationId === undefined) return;
  if (typeof allocationId !== "string" || allocationId.length === 0) {
    throw new ConflictError(
      "Approval gate: alokasi belum di-approve pelelang.",
      "APPROVAL_GATE_LOCKED",
    );
  }
  const allocation = await callBackend(`/api/allocations/${encodeURIComponent(allocationId)}`, {
    ...(ctx.sessionCookie ? { cookie: ctx.sessionCookie } : {}),
    ...(ctx.actorToken ? { actorToken: ctx.actorToken } : {}),
    runId: ctx.runId,
    schema: allocationSummarySchema,
  });
  if (allocation.status !== "approved") {
    throw new ConflictError(
      "Approval gate: alokasi belum di-approve pelelang.",
      "APPROVAL_GATE_LOCKED",
    );
  }
}
