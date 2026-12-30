import { Elysia } from "elysia";
import { runAgent } from "../agent/loop";
import { tools } from "../agent/tools";
import { FakeLlmClient, hasLlmKey, OpenAiCompatibleClient } from "../infra/llm/client";
import { requireRole } from "../lib/auth-guard";
import { getAgentLog, listTrace } from "../modules/agent-log/service";
import { ValidationError } from "../shared/errors";

export const agentRoutes = new Elysia()
  .get("/agent/trace", async ({ request, query }) => {
    await requireRole(request.headers, ["pelelang"]);
    if (typeof query.allocationId === "string" && query.allocationId) {
      return listTrace(query.allocationId);
    }
    return getAgentLog(typeof query.runId === "string" && query.runId ? query.runId : undefined);
  })
  .post("/agent/run", async ({ request, body }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const payload = (body ?? {}) as { goal?: string; tasks?: unknown };
    const goal = String(payload.goal ?? "").trim();
    if (!goal) throw new ValidationError("Field goal wajib ada.");
    const llm = hasLlmKey()
      ? new OpenAiCompatibleClient()
      : new FakeLlmClient(() => ({
          text: "LLM_API_KEY kosong, agent jalan lewat fallback deterministik di endpoint intake/nego.",
          toolCalls: [],
        }));
    const tasks = Array.isArray(payload.tasks)
      ? (payload.tasks as Array<{ label: string; tool: string }>)
      : undefined;
    return runAgent(
      goal,
      tools,
      llm,
      { role: actor.role, actorId: actor.userId, runId: crypto.randomUUID() },
      { tasks },
    );
  });
