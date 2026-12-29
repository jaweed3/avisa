import {
  createAgentRun,
  getAgentLog,
  listTrace,
  recordTrace,
  updateAgentRun,
  type AgentTask,
} from "../infra/db/repo";

export type { AgentTask };

/** Trace tidak boleh menjatuhkan loop agent; DB mati tercatat di health check. */
async function safe(fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch {
    // sengaja ditelan, lihat komentar di atas
  }
}

export const trace = {
  startRun: (runId: string, goal: string, tasks: AgentTask[]) =>
    safe(() => createAgentRun(runId, goal, tasks)),
  updateRun: (runId: string, patch: { tasks?: AgentTask[]; status?: string }) =>
    safe(() => updateAgentRun(runId, patch)),
  record: (runId: string, tool: string, input: unknown, output: string, thinking = "", step = 0) =>
    safe(() => recordTrace(runId, tool, input, output, thinking, step)),
  list: listTrace,
  log: getAgentLog,
};
