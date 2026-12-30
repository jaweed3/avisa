import { Elysia } from "elysia";
import { runAgentTask } from "../infra/ai-client";
import { requireRole } from "../lib/auth-guard";
import { ok } from "../lib/response";
import { serializeAgentRun, serializeAgentTrace } from "../lib/serializers";
import { getAgentLog, listAgentRuns, listTrace } from "../modules/agent-log/service";
import { ValidationError } from "../shared/errors";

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
    const result = await runAgentTask({
      goal,
      role: actor.role,
      actor_id: actor.userId,
      run_id: crypto.randomUUID(),
      tasks,
    });
    return ok("Orkestrasi agen selesai.", result);
  });
