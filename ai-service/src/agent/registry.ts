import type { z } from "zod";
import type { LlmToolSchema } from "../llm/client";

export interface ToolContext {
  actorId: string;
  role: "pelelang" | "mitra" | "agent";
  runId: string;
  /** Cookie session Better Auth yang diteruskan ke backend saat tool memanggil HTTP. */
  sessionCookie?: string;
}

export type Permission = "public" | "pelelang" | "pelelang_approved" | "partner_own_offer";

/**
 * Siapa yang boleh memicu tool: `agent` (otonom dalam batas izin) atau
 * `human` (keputusan manusia: approval gate, uang, batal, turun grade).
 * Tool `human` tidak pernah dikirim ke LLM dan ditolak kalau dipanggil loop.
 */
export type ToolAuthority = "agent" | "human";

export interface ToolDef<T> {
  name: string;
  description: string;
  input: z.ZodType<T>;
  parameters: Record<string, unknown>;
  permission: Permission;
  authority?: ToolAuthority;
  sideEffect: "read" | "write" | "external";
  idempotencyKey?: (input: T) => string;
  handler: (input: T, ctx: ToolContext) => Promise<string>;
}

export function defineTool<T>(tool: ToolDef<T>): ToolDef<T> {
  return tool;
}

/** Tool yang boleh dipakai agent otonom (bukan keputusan manusia). */
export function toolsForAgent(all: AnyTool[]): AnyTool[] {
  return all.filter((tool) => (tool.authority ?? "agent") === "agent");
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyTool = ToolDef<any>;

export function toLlmSchema(tools: AnyTool[]): LlmToolSchema[] {
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: t.parameters,
  }));
}
