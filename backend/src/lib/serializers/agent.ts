import type { AgentRunRecord, AgentTraceRecord } from "../../db/repo/agent";
import { iso } from "./iso";

export function serializeAgentRun(run: AgentRunRecord) {
  return {
    id: run.id,
    goal: run.goal,
    tasks: run.tasks ?? [],
    status: run.status,
    actor_role: run.actorRole ?? null,
    actor_id: run.actorId ?? null,
    usage: run.usage ?? null,
    created_at: iso(run.createdAt),
    finished_at: iso(run.finishedAt),
  };
}

export function serializeAgentTrace(row: AgentTraceRecord) {
  return {
    id: row.id,
    run_id: row.runId,
    allocation_id: row.allocationId,
    step: row.step,
    tool: row.tool,
    kind: row.kind,
    error_code: row.errorCode,
    thinking: row.thinking,
    input: row.input,
    output: row.output,
    created_at: iso(row.createdAt),
  };
}
