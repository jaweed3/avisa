import type { AgentTask } from "../shared/agent";

export type { AgentTask };

export interface TraceRecord {
  step: number;
  tool: string;
  /** tool | guardrail | final — log reasoning tetap di `thinking`. */
  kind: string;
  errorCode: string | null;
  input: unknown;
  output: string;
  thinking: string;
  createdAt: string;
}

export interface TraceMeta {
  kind?: "tool" | "guardrail" | "final";
  errorCode?: string | null;
}

export interface RunState {
  runId: string;
  goal: string;
  tasks: AgentTask[];
  status: "running" | "done" | "failed";
  trace: TraceRecord[];
}

/** Batas ukuran yang disimpan di trace (DB TEXT). */
export const TRACE_OUTPUT_MAX_CHARS = 8_000;
const SENSITIVE_KEYS = /(phone|token|key|password|secret|authorization|cookie)/i;

function clamp(text: string, max: number): string {
  return text.length <= max
    ? text
    : `${text.slice(0, max)}… (terpotong ${text.length - max} karakter)`;
}

/** Redaksi field sensitif di input trace; agent tidak boleh meninggalkan rahasia di log. */
export function redactInput(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(redactInput);
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    result[key] = SENSITIVE_KEYS.test(key) ? "***" : redactInput(item);
  }
  return result;
}

const runs = new Map<string, RunState>();

/**
 * Pencatat trace in-memory untuk ai-service.
 * Service ini tidak menyentuh DB secara langsung; backend menyalin run + trace
 * ke tabel agent_runs/agent_trace setelah panggilan selesai.
 */
export const trace = {
  startRun: async (runId: string, goal: string, tasks: AgentTask[]) => {
    runs.set(runId, { runId, goal, tasks: structuredClone(tasks), status: "running", trace: [] });
  },
  updateRun: async (runId: string, patch: { tasks?: AgentTask[]; status?: string }) => {
    const existing = runs.get(runId);
    if (!existing) return;
    if (patch.tasks) existing.tasks = structuredClone(patch.tasks);
    if (patch.status === "done" || patch.status === "failed" || patch.status === "running") {
      existing.status = patch.status;
    }
  },
  record: async (
    runId: string,
    tool: string,
    input: unknown,
    output: string,
    thinking = "",
    step = 0,
    meta: TraceMeta = {},
  ) => {
    const existing = runs.get(runId);
    if (!existing) return;
    existing.trace.push({
      step,
      tool,
      kind: meta.kind ?? "tool",
      errorCode: meta.errorCode ?? null,
      input: redactInput(input),
      output: clamp(output, TRACE_OUTPUT_MAX_CHARS),
      thinking: clamp(thinking, TRACE_OUTPUT_MAX_CHARS),
      createdAt: new Date().toISOString(),
    });
  },
  getRun: (runId: string) => runs.get(runId) ?? null,
};
