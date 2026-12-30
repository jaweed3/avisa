import {
  findAgentRun,
  findAgentRuns,
  findAllTrace,
  findLatestAgentRun,
  findTraceByAllocation,
  findTraceByRun,
  insertAgentRun,
  insertTrace,
  patchAgentRun,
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

export interface AgentRunTraceInput {
  step: number;
  tool: string;
  thinking: string;
  input: unknown;
  output: string;
  /** tool | guardrail | final */
  kind?: string;
  errorCode?: string | null;
}

export interface SaveAgentRunInput {
  runId: string;
  goal: string;
  tasks: AgentTask[];
  status: "running" | "done" | "failed";
  trace: AgentRunTraceInput[];
  actorRole?: string;
  actorId?: string;
  usage?: { input_tokens: number; output_tokens: number } | null;
}

/**
 * Simpan satu run agen beserta jejak langkahnya dalam satu transaksi.
 * Orkestrasi berjalan di ai-service (tanpa DB), jadi backend yang menuliskan
 * run dan trace ke tabel agent_runs/agent_trace setelah panggilan selesai.
 */
export async function saveAgentRun(input: SaveAgentRunInput): Promise<void> {
  await getDb().transaction(async (tx) => {
    await insertAgentRun(tx, input.runId, input.goal, input.tasks, {
      actorRole: input.actorRole,
      actorId: input.actorId,
      usage: input.usage ?? null,
    });
    for (const item of input.trace) {
      await insertTrace(tx, {
        runId: input.runId,
        step: item.step,
        tool: item.tool,
        thinking: item.thinking,
        input: item.input,
        output: item.output,
        kind: item.kind,
        errorCode: item.errorCode,
      });
    }
    await patchAgentRun(tx, input.runId, {
      tasks: input.tasks,
      status: input.status,
      usage: input.usage ?? null,
    });
  });
}

/** Log lengkap satu run: goal, task list, thinking dan tool call per langkah. */
export async function getAgentLog(runId?: string): Promise<AgentLog> {
  const db = getDb();
  const run = runId ? await findAgentRun(db, runId) : await findLatestAgentRun(db);
  if (!run) return { run: null, trace: [] };
  const trace = await findTraceByRun(db, run.id);
  return { run, trace };
}
