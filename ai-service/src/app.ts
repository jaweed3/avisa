import { cors } from "@elysiajs/cors";
import { Elysia } from "elysia";
import { ZodError } from "zod";
import { runAgent } from "./agent/loop";
import { TOOL_SPECS } from "./agent/tool-specs";
import { env } from "./config/env";
import { parseIntake } from "./intake/service";
import { FakeLlmClient, hasLlmKey, OpenAiCompatibleClient } from "./llm/client";
import { GroqStt } from "./llm/stt";
import { parseReply } from "./reply/parse";
import { AppError, ForbiddenError, ValidationError } from "./shared/errors";
import {
  agentRunRequestSchema,
  intakeRequestSchema,
  replyParseRequestSchema,
} from "./shared/schemas";

function checkInternalKey(headers: Headers): void {
  if (!env.AI_SERVICE_KEY) return;
  if (headers.get("x-internal-key") !== env.AI_SERVICE_KEY) {
    throw new ForbiddenError("Header x-internal-key tidak valid.");
  }
}

export function createApp() {
  return new Elysia()
    .use(
      cors({
        origin: env.CORS_ORIGINS,
        credentials: true,
        methods: ["GET", "POST", "OPTIONS"],
        allowedHeaders: ["Content-Type", "x-internal-key"],
      }),
    )
    .onError(({ error, set }) => {
      if (error instanceof AppError) {
        set.status = error.httpStatus;
        return { error: error.message };
      }
      if (error instanceof ZodError) {
        set.status = 400;
        return { error: error.issues.map((issue) => issue.message).join("; ") };
      }
      set.status = 400;
      return { error: error instanceof Error ? error.message : String(error) };
    })
    .get("/health", () => ({
      ok: true,
      service: "ai-service",
      llm: hasLlmKey(),
      model: env.LLM_MODEL,
    }))
    .post("/intake/parse", async ({ request, body }) => {
      checkInternalKey(request.headers);
      return parseIntake(intakeRequestSchema.parse(body).text);
    })
    .post("/intake/audio", async ({ request, body }) => {
      checkInternalKey(request.headers);
      const file = (body as { file?: File } | null)?.file;
      if (!file) throw new ValidationError("Field file audio wajib ada.");
      const text = await new GroqStt().transcribe(file, file.name || "audio.webm");
      return { text, ...(await parseIntake(text)) };
    })
    .post("/reply/parse", async ({ request, body }) => {
      checkInternalKey(request.headers);
      const input = replyParseRequestSchema.parse(body);
      const reply = await parseReply(input.text, {
        referencePricePerKg: input.referencePricePerKg,
      });
      return { reply, source: hasLlmKey() ? "llm" : "fallback" };
    })
    .get("/agent/tools", ({ request }) => {
      checkInternalKey(request.headers);
      return { items: TOOL_SPECS };
    })
    .post("/agent/run", async ({ request, body }) => {
      checkInternalKey(request.headers);
      const input = agentRunRequestSchema.parse(body);
      const llm = hasLlmKey()
        ? new OpenAiCompatibleClient()
        : new FakeLlmClient(() => ({
            text: "LLM_API_KEY kosong di ai-service. Gunakan endpoint parsing deterministik atau isi LLM_API_KEY untuk orkestrasi penuh.",
            toolCalls: [],
          }));
      // Adapter HTTP tool dieksekusi di backend-client.ts oleh tim AI Service.
      return runAgent(
        input.goal,
        [],
        llm,
        { role: input.role, actorId: input.actorId, runId: input.runId ?? crypto.randomUUID() },
        { tasks: input.tasks },
      );
    });
}
