import type { AgentTask } from "../shared/agent";

export type { AgentTask };

export interface TraceRecord {
  step: number;
  tool: string;
  input: unknown;
  output: string;
  thinking: string;
  createdAt: string;
}

export interface RunState {
  runId: string;
  goal: string;
  tasks: AgentTask[];
  status: "running" | "done" | "failed";
  trace: TraceRecord[];
}

const runs = new Map<string, RunState>();

/**
 * Pencatat trace in-memory untuk ai-service.
 * Service ini tidak menyentuh DB secara langsung; integrasi persistensi
 * ke endpoint backend dapat ditambahkan oleh pemilik ai-service.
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
  ) => {
    const existing = runs.get(runId);
    if (!existing) return;
    existing.trace.push({
      step,
      tool,
      input,
      output,
      thinking,
      createdAt: new Date().toISOString(),
    });
  },
  getRun: (runId: string) => runs.get(runId) ?? null,
};
