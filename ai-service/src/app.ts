import { timingSafeEqual } from "node:crypto";
import { cors } from "@elysiajs/cors";
import { Elysia } from "elysia";
import { ZodError } from "zod";
import { runAgent } from "./agent/loop";
import { trace as agentTrace } from "./agent/trace";
import { TOOL_SPECS } from "./agent/tool-specs";
import { tools as agentTools } from "./agent/tools";
import { toolsForAgent } from "./agent/registry";
import { env } from "./config/env";
import { answerGuideQuestion } from "./guide/knowledge";
import { parseIntake } from "./intake/service";
import { fail, ok } from "./lib/response";
import { FakeLlmClient, hasLlmKey, llmConfig, OpenAiCompatibleClient } from "./llm/client";
import { GroqStt, sttConfig } from "./llm/stt";
import { parseReply } from "./reply/parse";
import {
  AppError,
  ForbiddenError,
  RateLimitError,
  UpstreamError,
  ValidationError,
} from "./shared/errors";
import {
  agentRunRequestSchema,
  guideAskRequestSchema,
  intakeRequestSchema,
  replyParseRequestSchema,
} from "./shared/schemas";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const AUDIO_TYPES = new Set([
  "audio/webm",
  "video/webm",
  "audio/ogg",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/mp4",
  "audio/m4a",
]);

function sameKey(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function checkInternalKey(headers: Headers): void {
  if (!env.AI_SERVICE_KEY) return;
  const provided = headers.get("x-internal-key") ?? "";
  if (!sameKey(provided, env.AI_SERVICE_KEY)) {
    throw new ForbiddenError("Header x-internal-key tidak valid.", "INVALID_INTERNAL_KEY");
  }
}

export function createApp() {
  return new Elysia({ serve: { maxRequestBodySize: MAX_AUDIO_BYTES } })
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
        return fail(error.message, error.code, error.errors);
      }
      if (error instanceof ZodError) {
        set.status = 400;
        return fail(
          "Validasi gagal pada input yang dikirim.",
          "VALIDATION_ERROR",
          error.issues.map((issue) => ({
            field: issue.path.join(".") || "body",
            message: issue.message,
          })),
        );
      }
      console.error("[ai-service]", error instanceof Error ? error.name : "error");
      set.status = 500;
      return fail("Terjadi kesalahan internal pada ai-service.", "INTERNAL_ERROR");
    })
    .get("/health", () => {
      const llmAvailable = hasLlmKey();
      const cfg = llmConfig();
      return ok(
        llmAvailable ? "AI service aktif." : "AI service aktif dalam mode cadangan deterministik.",
        {
          service: "ai-service",
          llm_available: llmAvailable,
          internal_key_required: Boolean(env.AI_SERVICE_KEY),
          provider: cfg.provider,
          model: cfg.model,
          fallback_models: cfg.models.slice(1),
          stt_model: sttConfig().model,
        },
      );
    })
    .post("/intake/parse", async ({ request, body }) => {
      checkInternalKey(request.headers);
      const parsed = await parseIntake(intakeRequestSchema.parse(body).text);
      const message =
        parsed.batches.length === 0
          ? "Tidak ada batch yang dapat diekstrak."
          : parsed.source === "fallback"
            ? "Ekstraksi batch berhasil lewat fallback deterministik."
            : "Ekstraksi batch berhasil.";
      return ok(message, {
        batches: parsed.batches,
        warnings: parsed.warnings,
        source: parsed.source,
      });
    })
    .post("/intake/audio", async ({ request, body }) => {
      checkInternalKey(request.headers);
      const file = (body as { file?: File } | null)?.file;
      if (!file) {
        throw new ValidationError("Field file audio wajib ada.", "AUDIO_FILE_REQUIRED");
      }
      if (file.size > MAX_AUDIO_BYTES) {
        throw new ValidationError("Ukuran audio melebihi batas 10 MB.", "AUDIO_INVALID", [
          { field: "file", message: "Ukuran audio maksimal 10 MB." },
        ]);
      }
      if (file.type && !AUDIO_TYPES.has(file.type)) {
        throw new ValidationError(
          `Tipe audio ${file.type} tidak didukung (gunakan webm/ogg/mpeg/wav/mp4).`,
          "AUDIO_INVALID",
          [{ field: "file", message: "Format audio tidak didukung." }],
        );
      }
      let text: string;
      try {
        text = await new GroqStt().transcribe(file, file.name || "audio.webm");
      } catch {
        throw new UpstreamError(
          "Transkripsi audio gagal diproses oleh provider STT.",
          "STT_UPSTREAM_ERROR",
        );
      }
      const parsed = await parseIntake(text);
      return ok("Audio berhasil ditranskripsi dan diekstrak.", {
        text,
        batches: parsed.batches,
        warnings: parsed.warnings,
        source: parsed.source,
      });
    })
    .post("/reply/parse", async ({ request, body }) => {
      checkInternalKey(request.headers);
      const input = replyParseRequestSchema.parse(body);
      const parsed = await parseReply(input.text, {
        referencePricePerKg: input.reference_price_per_kg,
      });
      const reply = parsed
        ? {
            action: parsed.action,
            ...(parsed.pricePerKg !== undefined ? { price_per_kg: parsed.pricePerKg } : {}),
            ...(parsed.kg !== undefined ? { kg: parsed.kg } : {}),
          }
        : null;
      return ok(
        reply
          ? "Balasan mitra berhasil dipahami."
          : "Balasan mitra tidak dapat dikenali secara meyakinkan.",
        {
          reply,
          source: hasLlmKey() ? "llm" : "fallback",
        },
      );
    })
    .post("/guide/ask", async ({ request, body }) => {
      checkInternalKey(request.headers);
      const input = guideAskRequestSchema.parse(body);
      const llm = hasLlmKey() ? new OpenAiCompatibleClient() : null;
      const result = await answerGuideQuestion(
        {
          question: input.question,
          role: input.role,
          currentPath: input.current_path,
          history: input.history,
        },
        llm,
      );
      return ok("Panduan Avisa berhasil dijawab.", {
        reply: result.reply,
        pose: result.pose,
        links: result.links,
        source: result.source,
      });
    })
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
        : new FakeLlmClient(() => ({
            text: "LLM_API_KEY kosong di ai-service. Gunakan endpoint parsing deterministik atau isi LLM_API_KEY untuk orkestrasi penuh.",
            toolCalls: [],
          }));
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
          },
          { tasks: input.tasks },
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
}
