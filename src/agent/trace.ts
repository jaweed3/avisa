import { insertAgentRun, insertTrace, patchAgentRun } from "../infra/db/repo/agent";
import { getDb } from "../infra/db/client";
import type { AgentTask } from "../shared/agent";

export type { AgentTask };

/** Trace tidak boleh menjatuhkan loop agent; DB mati tercatat di health check. */
async function safe(fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch {
    // sengaja ditelan, lihat komentar di atas
  }
}

/** Pencatat jejak agent. Membaca trace ada di modules/agent-log/service.ts. */
export const trace = {
  startRun: (runId: string, goal: string, tasks: AgentTask[]) =>
    safe(() => insertAgentRun(getDb(), runId, goal, tasks)),
  updateRun: (runId: string, patch: { tasks?: AgentTask[]; status?: string }) =>
    safe(() => patchAgentRun(getDb(), runId, patch)),
  record: (runId: string, tool: string, input: unknown, output: string, thinking = "", step = 0) =>
    safe(() => insertTrace(getDb(), { runId, step, tool, thinking, input, output })),
};
