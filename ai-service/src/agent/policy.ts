import { ForbiddenError } from "../shared/errors";
import type { AnyTool, ToolContext } from "./registry";

/**
 * Guardrail kebijakan akses di level ai-service.
 * Verifikasi final approval gate dan kepemilikan offer tetap wajib ditegakkan
 * oleh backend saat tool mengeksekusi request HTTP.
 */
export async function assertAllowed(
  tool: AnyTool,
  _input: Record<string, unknown>,
  ctx: ToolContext,
): Promise<void> {
  if (
    (tool.permission === "pelelang" || tool.permission === "pelelang_approved") &&
    ctx.role === "mitra"
  ) {
    throw new ForbiddenError(`Tool ${tool.name} hanya untuk pelelang.`);
  }
}
