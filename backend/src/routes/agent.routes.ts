import { Elysia } from "elysia";
import { runAgentTask, type AgentRunTraceRecord } from "../infra/ai-client";
import { requireRole } from "../lib/auth-guard";
import { ok } from "../lib/response";
import { serializeAgentRun, serializeAgentTrace } from "../lib/serializers";
import {
  getAgentLog,
  listAgentRuns,
  listTrace,
  saveAgentRun,
  type AgentTask,
} from "../modules/agent-log/service";
import { ValidationError } from "../shared/errors";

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
  }));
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
    const payload = (body ?? {}) as { goal?: string; tasks?: unknown };
    const goal = String(payload.goal ?? "").trim();
    if (!goal) {
      throw new ValidationError("Field goal wajib ada.", "VALIDATION_ERROR", [
        { field: "goal", message: "Field goal wajib diisi." },
      ]);
    }
    const tasks = Array.isArray(payload.tasks)
      ? (payload.tasks as Array<{ label: string; tool: string }>)
      : undefined;
    const runId = crypto.randomUUID();
    try {
      // Orkestrasi ada di ai-service; cookie session diteruskan supaya tiap
      // tool call ke backend tetap berjalan sebagai aktor yang sah.
      const result = await runAgentTask(
        { goal, role: actor.role, actor_id: actor.userId, run_id: runId, tasks },
        request.headers.get("cookie") ?? undefined,
      );
      await saveAgentRun({
        runId,
        goal,
        tasks: result.tasks.map(toAgentTask),
        status: "done",
        trace: toRunTrace(result.trace),
      }).catch((error) => {
        console.error(
          `Gagal menyimpan trace agen: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
      return ok("Orkestrasi agen selesai.", result);
    } catch (error) {
      await saveAgentRun({ runId, goal, tasks: [], status: "failed", trace: [] }).catch(() => {
        // pencatatan run gagal tidak menutupi error aslinya
      });
      throw error;
    }
  });
