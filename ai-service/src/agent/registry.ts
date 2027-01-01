import type { z } from "zod";
import type { LlmToolSchema } from "../llm/types";

export type AgentRole = "pelelang" | "mitra" | "agent";

export interface ToolContext {
  actorId: string;
  role: AgentRole;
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

export type ToolSideEffect = "read" | "write" | "external";

/** Input tool sesudah divalidasi skema Zod-nya: selalu objek. */
export type ToolInput = Record<string, unknown>;

/**
 * Satu-satunya peta permission -> peran yang boleh. Dipakai registry untuk
 * memilih tool yang dikirim ke model dan policy untuk menolak panggilan:
 * dua-duanya membaca tabel yang sama supaya tidak bisa berbeda pendapat.
 */
const PERMISSION_ROLES: Record<Permission, readonly AgentRole[]> = {
  public: ["pelelang", "mitra", "agent"],
  pelelang: ["pelelang"],
  pelelang_approved: ["pelelang"],
  partner_own_offer: ["pelelang", "mitra"],
  mitra: ["mitra"],
  shared: ["pelelang", "mitra"],
};

/** Fail-closed: permission atau peran yang tidak dikenal selalu ditolak. */
export function isRoleAllowed(permission: Permission, role: AgentRole): boolean {
  const roles: readonly AgentRole[] | undefined = PERMISSION_ROLES[permission];
  return roles !== undefined && roles.includes(role);
}

/** Definisi tool bertipe penuh, ditulis sekali di file domain masing-masing. */
export interface ToolDef<T extends ToolInput> {
  name: string;
  /** Deskripsi untuk model: kapan tool dipakai dan batasnya. */
  description: string;
  /**
   * Ringkasan katalog untuk GET /agent/tools. Wajib untuk tool produksi;
   * katalog diturunkan dari definisi ini, bukan daftar terpisah.
   */
  summary?: string;
  /** Endpoint backend padanan tool; `null` = lokal di ai-service. */
  backendEndpoint?: string | null;
  input: z.ZodType<T>;
  parameters: Record<string, unknown>;
  permission: Permission;
  authority?: ToolAuthority;
  sideEffect: ToolSideEffect;
  idempotencyKey?: (input: T) => string;
  handler: (input: T, ctx: ToolContext) => Promise<string>;
}

/**
 * Tool yang sudah terdaftar di registry: tipe input spesifiknya sudah
 * dibungkus `defineTool`, jadi pemanggil (loop, policy, katalog) bekerja
 * dengan bentuk seragam tanpa `any`. Input tetap divalidasi skema Zod
 * aslinya sebelum handler jalan.
 */
export interface RegisteredTool {
  name: string;
  description: string;
  summary?: string;
  backendEndpoint?: string | null;
  input: z.ZodType<ToolInput>;
  parameters: Record<string, unknown>;
  permission: Permission;
  authority: ToolAuthority;
  sideEffect: ToolSideEffect;
  idempotencyKey?: (input: ToolInput) => string;
  handler: (input: ToolInput, ctx: ToolContext) => Promise<string>;
}

export function defineTool<T extends ToolInput>(tool: ToolDef<T>): RegisteredTool {
  return {
    name: tool.name,
    description: tool.description,
    ...(tool.summary !== undefined ? { summary: tool.summary } : {}),
    ...(tool.backendEndpoint !== undefined ? { backendEndpoint: tool.backendEndpoint } : {}),
    // Skema aslinya tetap yang memvalidasi; cast ini hanya menyamakan
    // bentuk terdaftar, bukan melewati validasi.
    input: tool.input as z.ZodType<ToolInput>,
    parameters: tool.parameters,
    permission: tool.permission,
    authority: tool.authority ?? "agent",
    sideEffect: tool.sideEffect,
    ...(tool.idempotencyKey
      ? { idempotencyKey: (input: ToolInput) => tool.idempotencyKey?.(input as T) ?? "" }
      : {}),
    handler: (input, ctx) => tool.handler(input as T, ctx),
  };
}

/** Tool yang boleh dipakai agent otonom (bukan keputusan manusia). */
export function toolsForAgent(all: readonly RegisteredTool[]): RegisteredTool[] {
  return all.filter((tool) => tool.authority === "agent");
}

export interface ToolSelectionContext {
  role: AgentRole;
  /**
   * Nama tool dalam rencana tugas run ini. Bila ada, tool write/external
   * di luar rencana tidak dikirim ke model (disiplin rencana di loop juga
   * menolaknya); tool read tetap dikirim supaya agent bisa membaca state.
   */
  taskTools?: readonly string[];
}

/**
 * Tool yang dikirim ke model untuk satu run: hanya tool agent yang
 * diizinkan untuk peran pemanggil dan relevan dengan konteks tugas.
 * Registry penuh tetap dipakai loop untuk mengenali panggilan terlarang
 * (keputusan manusia, peran salah) dan menolaknya dengan pesan jelas.
 */
export function selectToolsForRun(
  all: readonly RegisteredTool[],
  context: ToolSelectionContext,
): RegisteredTool[] {
  const taskTools =
    context.taskTools && context.taskTools.length > 0 ? new Set(context.taskTools) : null;
  return toolsForAgent(all).filter((tool) => {
    if (!isRoleAllowed(tool.permission, context.role)) return false;
    if (taskTools && tool.sideEffect !== "read" && !taskTools.has(tool.name)) return false;
    return true;
  });
}

export function toLlmSchema(tools: readonly RegisteredTool[]): LlmToolSchema[] {
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: t.parameters,
  }));
}
