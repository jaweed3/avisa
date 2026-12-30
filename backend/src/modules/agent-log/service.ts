import {
  findAgentRun,
  findAgentRuns,
  findAllTrace,
  findLatestAgentRun,
  findTraceByAllocation,
  findTraceByRun,
  type AgentRunRecord,
  type AgentTraceRecord,
} from "../../db/repo/agent";
import { getDb } from "../../db/client";
import type { AgentTask } from "../../shared/agent";

export type { AgentTask };

export interface AgentLog {
  run: AgentRunRecord | null;
  trace: AgentTraceRecord[];
}

export async function listAgentRuns(): Promise<AgentRunRecord[]> {
  return findAgentRuns(getDb());
}

export async function listTrace(allocationId?: string): Promise<AgentTraceRecord[]> {
  const db = getDb();
  return allocationId ? findTraceByAllocation(db, allocationId) : findAllTrace(db);
}

/** Log lengkap satu run: goal, task list, thinking dan tool call per langkah. */
export async function getAgentLog(runId?: string): Promise<AgentLog> {
  const db = getDb();
  const run = runId ? await findAgentRun(db, runId) : await findLatestAgentRun(db);
  if (!run) return { run: null, trace: [] };
  const trace = await findTraceByRun(db, run.id);
  return { run, trace };
}
