import { Elysia } from "elysia";
import { z } from "zod";
import { env } from "../config/env";
import { runAgentTask, type AgentRunTraceRecord } from "../infra/ai-client";
import { auditContext } from "../lib/audit";
import { requireRole, type AuthActor } from "../lib/auth-guard";
import {
  AGENT_MAX_CONCURRENT_RUNS,
  enforceActorRate,
  takeAgentDailyQuota,
} from "../lib/rate-limit-policy";
import { ok } from "../lib/response";
import { serializeAgentRun, serializeAgentTrace } from "../lib/serializers";
import {
  getAgentLog,
  listAgentRuns,
  listTrace,
  saveAgentRun,
  type AgentTask,
} from "../modules/agent-log/service";
import { AGENT_TOOL_NAMES } from "../shared/agent-tools";
import { RateLimitError, ServiceUnavailableError, ValidationError } from "../shared/errors";

const AGENT_TOOL_SET = new Set<string>(AGENT_TOOL_NAMES);

const agentRunBodySchema = z
  .object({
    goal: z
      .string()
      .min(3, "Field goal minimal 3 karakter.")
      .max(2000, "Field goal maksimal 2000 karakter."),
    tasks: z
      .array(
        z
          .object({
            label: z.string().min(1).max(200),
            tool: z.string().min(1).max(64),
          })
          .strict(),
      )
      .max(10, "Maksimal 10 tugas per run.")
      .optional(),
  })
  .strict();

const TASK_STATUSES = new Set<AgentTask["status"]>(["pending", "running", "done", "failed"]);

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

export const agentRoutes = new Elysia()
  .get("/agent/runs", async ({ request }) => {
    await requireRole(request.headers, ["pelelang"]);
    const runs = await listAgentRuns();
    return ok("Daftar histori run agen berhasil dimuat.", {
      items: runs.map(serializeAgentRun),
    });
  })
  .get("/agent/trace", async ({ request, query }) => {
    await requireRole(request.headers, ["pelelang"]);
    if (typeof query.allocation_id === "string" && query.allocation_id) {
      const trace = await listTrace(query.allocation_id);
      return ok("Jejak langkah agen berhasil dimuat.", {
        run: null,
        trace: trace.map(serializeAgentTrace),
      });
    }
    const runId = typeof query.run_id === "string" && query.run_id ? query.run_id : undefined;
    const log = await getAgentLog(runId);
    return ok(log.run ? "Jejak langkah agen berhasil dimuat." : "Belum ada jejak run agen.", {
      run: log.run ? serializeAgentRun(log.run) : null,
      trace: log.trace.map(serializeAgentTrace),
    });
  })
  .post("/agent/run", async ({ request, body }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    if (!env.AGENT_ENABLED) {
      throw new ServiceUnavailableError(
        "Agent sedang dimatikan (AGENT_ENABLED=0).",
        "AGENT_DISABLED",
      );
    }
    const parsed = agentRunBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(
        "Validasi gagal pada input yang dikirim.",
        "VALIDATION_ERROR",
        parsed.error.issues.map((issue) => ({
          field: issue.path.join(".") || "body",
          message: issue.message,
        })),
      );
    }
    const goal = parsed.data.goal.trim();
    const tasks = parsed.data.tasks;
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
    const ctx = auditContext(request, actor);
    try {
      // Orkestrasi ada di ai-service; cookie session diteruskan supaya tiap
      // tool call ke backend tetap berjalan sebagai aktor yang sah.
      const result = await runAgentTask(
        { goal, role: actor.role, actor_id: actor.userId, run_id: runId, tasks },
        request.headers.get("cookie") ?? undefined,
      );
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
      return ok("Orkestrasi agen selesai.", { ...result, agent_run_id: ctx.runId });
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
  });
