import { Elysia } from "elysia";
import { runAgent } from "../agent/loop";
import { toolsForAgent } from "../agent/registry";
import { trace as agentTrace } from "../agent/trace";
import { TOOL_SPECS } from "../agent/tool-specs";
import { tools as agentTools } from "../agent/tools";
import { checkInternalKey } from "../http/internal-key";
import { ok } from "../lib/response";
import { FakeLlmClient, hasLlmKey, OpenAiCompatibleClient } from "../llm/client";
import { AppError, RateLimitError, UpstreamError } from "../shared/errors";
import { agentRunRequestSchema } from "../shared/schemas";

const NO_KEY_TEXT =
  "LLM_API_KEY kosong di ai-service. Gunakan endpoint parsing deterministik atau isi LLM_API_KEY untuk orkestrasi penuh.";

export const agentRoutes = new Elysia()
  .get("/agent/tools", ({ request }) => {
    checkInternalKey(request.headers);
    return ok("Daftar spesifikasi tool berhasil dimuat.", { items: TOOL_SPECS });
  })
  .post("/agent/run", async ({ request, body }) => {
    checkInternalKey(request.headers);
    const input = agentRunRequestSchema.parse(body);
    const llmAvailable = hasLlmKey();
    const llm = llmAvailable
      ? new OpenAiCompatibleClient()
      : new FakeLlmClient(() => ({ text: NO_KEY_TEXT, toolCalls: [] }));
    try {
      const cookie = request.headers.get("cookie") ?? undefined;
      const result = await runAgent(
        input.goal,
        toolsForAgent(agentTools),
        llm,
        {
          role: input.role,
          actorId: input.actor_id,
          runId: input.run_id ?? crypto.randomUUID(),
          ...(cookie ? { sessionCookie: cookie } : {}),
          ...(input.actor_token ? { actorToken: input.actor_token } : {}),
        },
        { tasks: input.tasks, ...(input.history ? { history: input.history } : {}) },
      );
      const run = agentTrace.getRun(result.runId);
      return ok(
        llmAvailable
          ? "Orkestrasi agen selesai."
          : "LLM_API_KEY kosong; jalankan melalui alur deterministik.",
        {
          run_id: result.runId,
          steps: result.steps,
          text: result.text,
          source: llmAvailable ? "llm" : "fallback",
          tasks: result.tasks,
          usage: {
            input_tokens: result.usage.inputTokens,
            output_tokens: result.usage.outputTokens,
          },
          trace: (run?.trace ?? []).map((item) => ({
            step: item.step,
            tool: item.tool,
            kind: item.kind,
            error_code: item.errorCode,
            thinking: item.thinking,
            input: item.input,
            output: item.output,
          })),
        },
      );
    } catch (err) {
      if (err instanceof AppError) throw err;
      console.error("agent run gagal:", err instanceof Error ? err.message : String(err));
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("429") || msg.toLowerCase().includes("rate limit")) {
        throw new RateLimitError("Kuota LLM tercapai saat menjalankan loop agen.");
      }
      throw new UpstreamError("Gagal berkomunikasi dengan provider LLM.", "LLM_UPSTREAM_ERROR");
    }
  });
