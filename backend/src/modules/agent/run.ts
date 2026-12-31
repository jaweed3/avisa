import { env } from "../../config/env";
import { runAgentTask, type AgentRunTraceRecord } from "../../infra/ai-client";
import { signActorToken } from "../../lib/actor-token";
import type { AuthActor } from "../../lib/auth-guard";
import {
  AGENT_MAX_CONCURRENT_RUNS,
  enforceActorRate,
  takeAgentDailyQuota,
} from "../../lib/rate-limit-policy";
import { AGENT_TOOL_NAMES } from "../../shared/agent-tools";
import { RateLimitError, ServiceUnavailableError, ValidationError } from "../../shared/errors";
import { saveAgentRun, type AgentTask } from "../agent-log/service";

const AGENT_TOOL_SET = new Set<string>(AGENT_TOOL_NAMES);
const TASK_STATUSES = new Set<AgentTask["status"]>(["pending", "running", "done", "failed"]);

export interface AgentRunInput {
  goal: string;
  tasks?: Array<{ label: string; tool: string }>;
  /** Kanal asal aksi: "web" (sesi cookie) atau "wa" (WhatsApp). */
  channel?: "web" | "wa";
  /** Riwayat percakapan kanal chat; diteruskan ke ai-service sebagai konteks. */
  history?: Array<{ role: "user" | "assistant"; content: string }>;
}

export interface AgentRunOutcome {
  run_id: string;
  steps: number;
  text: string;
  source: "llm" | "fallback";
  tasks: Array<{ label: string; tool: string; status: string }>;
  usage?: { input_tokens: number; output_tokens: number };
  trace: AgentRunTraceRecord[];
  agent_run_id: string;
}

function toAgentTask(task: { label: string; tool: string; status: string }): AgentTask {
  return {
    label: task.label,
    tool: task.tool,
    status: TASK_STATUSES.has(task.status as AgentTask["status"])
      ? (task.status as AgentTask["status"])
      : "done",
  };
}

function toRunTrace(records: AgentRunTraceRecord[] | undefined): AgentRunTraceRecord[] {
  return (records ?? []).map((record) => ({
    step: record.step,
    tool: record.tool,
    thinking: record.thinking ?? "",
    input: record.input ?? {},
    output: record.output,
    ...(record.kind ? { kind: record.kind } : {}),
    ...(record.errorCode ? { errorCode: record.errorCode } : {}),
  }));
}

/** Run aktif per user (in-memory): batasi run bersamaan supaya kuota tidak dihabiskan paralel. */
const activeRuns = new Map<string, number>();

function beginRun(actor: AuthActor): () => void {
  const key = `${actor.role}:${actor.userId}`;
  const current = activeRuns.get(key) ?? 0;
  if (current >= AGENT_MAX_CONCURRENT_RUNS) {
    throw new RateLimitError(
      `Maksimal ${AGENT_MAX_CONCURRENT_RUNS} run agent bersamaan per user. Tunggu run lain selesai.`,
    );
  }
  activeRuns.set(key, current + 1);
  return () => {
    const left = (activeRuns.get(key) ?? 1) - 1;
    if (left <= 0) activeRuns.delete(key);
    else activeRuns.set(key, left);
  };
}

/**
 * Satu pintu orkestrasi agent untuk semua kanal (HTTP web maupun WhatsApp).
 * Identitas aktor dibawa lewat token jarak pendek supaya tool call ke backend
 * berjalan sebagai aktor yang sah tanpa cookie sesi; otorisasi tetap di requireRole.
 */
export async function runAgentForActor(
  actor: AuthActor,
  input: AgentRunInput,
): Promise<AgentRunOutcome> {
  if (!env.AGENT_ENABLED) {
    throw new ServiceUnavailableError(
      "Agent sedang dimatikan (AGENT_ENABLED=0).",
      "AGENT_DISABLED",
    );
  }
  const goal = input.goal.trim();
  const tasks = input.tasks;
  if (tasks) {
    const forbidden = tasks.find((task) => !AGENT_TOOL_SET.has(task.tool));
    if (forbidden) {
      throw new ValidationError(
        `Tool ${forbidden.tool} tidak boleh dijalankan agent (tidak ada di katalog agent atau keputusan manusia).`,
        "VALIDATION_ERROR",
        [{ field: "tasks", message: `Tool ${forbidden.tool} bukan tool agent.` }],
      );
    }
  }
  enforceActorRate(actor, "agentRun");
  takeAgentDailyQuota(actor, env.AGENT_DAILY_MAX_RUNS);
  const release = beginRun(actor);

  const runId = crypto.randomUUID();
  const actorToken = signActorToken(actor, { channel: input.channel ?? "web" });
  try {
    const result = await runAgentTask({
      goal,
      role: actor.role,
      actor_id: actor.userId,
      run_id: runId,
      actor_token: actorToken,
      ...(tasks ? { tasks } : {}),
      ...(input.history?.length ? { history: input.history } : {}),
    });
    const usage = result.usage ?? null;
    await saveAgentRun({
      runId,
      goal,
      tasks: result.tasks.map(toAgentTask),
      status: "done",
      trace: toRunTrace(result.trace),
      actorRole: actor.role,
      actorId: actor.userId,
      usage,
    }).catch((error) => {
      console.error(
        `Gagal menyimpan trace agen: ${error instanceof Error ? error.message : String(error)}`,
      );
    });
    return { ...result, agent_run_id: runId };
  } catch (error) {
    await saveAgentRun({
      runId,
      goal,
      tasks: [],
      status: "failed",
      trace: [],
      actorRole: actor.role,
      actorId: actor.userId,
    }).catch(() => {
      // pencatatan run gagal tidak menutupi error aslinya
    });
    throw error;
  } finally {
    release();
  }
}
