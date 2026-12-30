import { asc, desc, eq, lt, sql } from "drizzle-orm";
import type { AgentTask } from "../../shared/agent";
import { newId } from "../../shared/id";
import { agentRuns, agentTrace } from "../schema";
import type { Executor } from "../types";

export type AgentRunRecord = typeof agentRuns.$inferSelect;
export type AgentTraceRecord = typeof agentTrace.$inferSelect;

export interface NewTraceRow {
  runId: string;
  step: number;
  tool: string;
  thinking: string;
  input: unknown;
  output: string;
  /** tool | guardrail | final */
  kind?: string;
  errorCode?: string | null;
}

/** Allocation yang dirujuk input tool, kalau ada: dipakai untuk filter trace per alokasi. */
function allocationIdOf(input: unknown): string | null {
  if (typeof input !== "object" || input === null) return null;
  const value = (input as Record<string, unknown>).allocationId;
  return typeof value === "string" ? value : null;
}

export interface AgentRunMeta {
  actorRole?: string;
  actorId?: string;
  usage?: { input_tokens: number; output_tokens: number } | null;
}

export async function insertAgentRun(
  exec: Executor,
  runId: string,
  goal: string,
  tasks: AgentTask[],
  meta: AgentRunMeta = {},
): Promise<void> {
  await exec.insert(agentRuns).values({
    id: runId,
    goal,
    tasks,
    status: "running",
    actorRole: meta.actorRole ?? null,
    actorId: meta.actorId ?? null,
    usage: meta.usage ?? null,
  });
}

export async function patchAgentRun(
  exec: Executor,
  runId: string,
  patch: { tasks?: AgentTask[]; status?: string; usage?: AgentRunMeta["usage"] },
): Promise<void> {
  await exec
    .update(agentRuns)
    .set({
      ...(patch.tasks ? { tasks: patch.tasks } : {}),
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.usage !== undefined ? { usage: patch.usage } : {}),
      ...(patch.status && patch.status !== "running" ? { finishedAt: new Date() } : {}),
    })
    .where(eq(agentRuns.id, runId));
}

/** Hapus jejak agent yang lebih tua dari batas retensi: log tidak boleh tumbuh selamanya. */
export async function deleteTraceOlderThan(exec: Executor, before: Date): Promise<number> {
  const rows = await exec
    .select({ id: agentTrace.id })
    .from(agentTrace)
    .where(lt(agentTrace.createdAt, before));
  if (rows.length === 0) return 0;
  await exec.delete(agentTrace).where(lt(agentTrace.createdAt, before));
  return rows.length;
}

export async function insertTrace(exec: Executor, row: NewTraceRow): Promise<void> {
  await exec.insert(agentTrace).values({
    id: newId(),
    runId: row.runId,
    step: row.step,
    tool: row.tool,
    kind: row.kind ?? "tool",
    errorCode: row.errorCode ?? null,
    thinking: row.thinking,
    input: row.input,
    output: row.output,
    allocationId: allocationIdOf(row.input),
  });
}

/** Urutan tampil trace: langkah naik, penutup agent paling akhir di langkahnya. */
function orderTrace(exec: Executor) {
  return exec
    .select()
    .from(agentTrace)
    .orderBy(
      asc(agentTrace.step),
      asc(sql`${agentTrace.tool} = 'agent.final'`),
      asc(agentTrace.createdAt),
    );
}

export async function findTraceByRun(exec: Executor, runId: string): Promise<AgentTraceRecord[]> {
  const rows = await exec
    .select()
    .from(agentTrace)
    .where(eq(agentTrace.runId, runId))
    .orderBy(
      asc(agentTrace.step),
      asc(sql`${agentTrace.tool} = 'agent.final'`),
      asc(agentTrace.createdAt),
    );
  return rows;
}

export async function findTraceByAllocation(
  exec: Executor,
  allocationId: string,
): Promise<AgentTraceRecord[]> {
  return exec
    .select()
    .from(agentTrace)
    .where(eq(agentTrace.allocationId, allocationId))
    .orderBy(
      asc(agentTrace.step),
      asc(sql`${agentTrace.tool} = 'agent.final'`),
      asc(agentTrace.createdAt),
    );
}

export async function findAllTrace(exec: Executor): Promise<AgentTraceRecord[]> {
  return orderTrace(exec);
}

export async function findAgentRun(exec: Executor, runId: string): Promise<AgentRunRecord | null> {
  const [row] = await exec.select().from(agentRuns).where(eq(agentRuns.id, runId));
  return row ?? null;
}

export async function findLatestAgentRun(exec: Executor): Promise<AgentRunRecord | null> {
  const [row] = await exec.select().from(agentRuns).orderBy(desc(agentRuns.createdAt)).limit(1);
  return row ?? null;
}

export async function findAgentRuns(exec: Executor, limit = 50): Promise<AgentRunRecord[]> {
  return exec.select().from(agentRuns).orderBy(desc(agentRuns.createdAt)).limit(limit);
}
