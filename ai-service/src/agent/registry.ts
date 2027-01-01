import type { z } from "zod";
import type { LlmToolSchema } from "../llm/types";

export interface ToolContext {
  actorId: string;
  role: "pelelang" | "mitra" | "agent";
  runId: string;
  /** Cookie session Better Auth yang diteruskan ke backend saat tool memanggil HTTP. */
  sessionCookie?: string;
  /**
   * Token aktor jarak pendek dari backend untuk aksi yang tidak lahir dari sesi
   * browser (mis. pesan WhatsApp). Diteruskan apa adanya ke header x-actor-token.
   */
  actorToken?: string;
}

/**
 * Aturan akses tool. "shared" = boleh dipanggil kedua peran; backend tetap
 * membatasi data mitra ke partnerId miliknya (GET /api/offers, /api/deals,
 * /api/demands sudah di-scope server untuk role mitra). "mitra" = khusus
 * mitra (request.quote, request.waitlist), ditolak untuk peran lain di policy dan backend.
 */
export type Permission =
  "public" | "pelelang" | "pelelang_approved" | "partner_own_offer" | "mitra" | "shared";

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
