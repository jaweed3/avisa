import type { LlmClient, LlmMessage, LlmReply, LlmToolSchema } from "./types";
import { llmConfig } from "./config";
import { AppError, RateLimitError, UpstreamError } from "../shared/errors";

const WIRE_TOOL_NAME = /^[a-zA-Z0-9_-]{1,64}$/;

export interface WireToolNames {
  /** schema tool yang siap dikirim (nama sudah disanitasi) */
  tools: LlmToolSchema[];
  /** nama wire -> nama asli (mis. intake_parse -> intake.parse) */
  reverse: Map<string, string>;
}

/**
 * Provider tertentu (mis. upstream OpenAI strict di balik gateway) menolak nama
 * tool bertitik seperti `intake.parse` dengan HTTP 400. Kirim sebagai `intake_parse`,
 * lalu petakan kembali ke nama asli saat membaca tool call dari respons.
 */
export function toWireToolSchema(tools: LlmToolSchema[]): WireToolNames {
  const used = new Set<string>();
  const reverse = new Map<string, string>();
  const wire = tools.map((tool) => {
    let name = WIRE_TOOL_NAME.test(tool.name)
      ? tool.name
      : tool.name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64) || "tool";
    if (used.has(name)) {
      let index = 1;
      while (used.has(`${name.slice(0, 60)}_${index}`)) index += 1;
      name = `${name.slice(0, 60)}_${index}`;
    }
    used.add(name);
    reverse.set(name, tool.name);
    return { ...tool, name };
  });
  return { tools: wire, reverse };
}

export function hasLlmKey(): boolean {
  const cfg = llmConfig();
  return cfg.apiKey.length > 0 && cfg.baseUrl.length > 0 && cfg.models.length > 0;
}

/** Adapter OpenAI-compatible: provider + model ganti lewat env, kode tidak berubah. */
/**
 * Argumen tool dari provider bisa rusak (terpotong batas token, model halusinasi
 * sintaks). Jangan jatuhkan run: bawa errornya ke loop supaya model bisa
 * memperbaiki panggilannya.
 */

function parseToolArguments(raw: string | undefined): {
  arguments: Record<string, unknown>;
  argumentsError?: string;
} {
  const text = raw?.trim() || "{}";
  try {
    const value: unknown = JSON.parse(text);
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      return {
        arguments: {},
        argumentsError: "argumen tool harus berupa objek JSON",
      };
    }
    return { arguments: value as Record<string, unknown> };
  } catch {
    return {
      arguments: {},
      argumentsError: `argumen tool bukan JSON valid: ${text.slice(0, 120)}`,
    };
  }
}

export class OpenAiCompatibleClient implements LlmClient {
  /** opencode-go butuh header x-opencode-session supaya request bisa di-route. */
  private readonly sessionId = crypto.randomUUID();

  private async post(
    cfg: ReturnType<typeof llmConfig>,
    model: string,
    messages: LlmMessage[],
    tools: LlmToolSchema[],
    options: { toolChoice?: "auto" | "required" | "none"; maxTokens?: number },
  ): Promise<Response> {
    return fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
        ...(cfg.provider === "opencode-go" ? { "x-opencode-session": this.sessionId } : {}),
        // Sebagian provider menolak request tanpa User-Agent browser-like.
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
      },
      body: JSON.stringify({
        model,
        messages: messages.map((m) => {
          if (m.role === "tool")
            return { role: "tool", tool_call_id: m.toolCallId, content: m.content };
          if (m.role === "assistant" && m.toolCalls?.length)
            return {
              role: "assistant",
              content: m.content || null,
              tool_calls: m.toolCalls.map((c) => ({
                id: c.id,
                type: "function",
                function: { name: c.name, arguments: JSON.stringify(c.arguments) },
              })),
            };
          return { role: m.role, content: m.content };
        }),
        tools: tools.map((t) => ({
          type: "function",
          function: { name: t.name, description: t.description, parameters: t.parameters },
        })),
        tool_choice: tools.length ? (options.toolChoice ?? "auto") : undefined,
        temperature: 0.2,
        max_tokens: options.maxTokens ?? 2000,
        reasoning_effort: "low",
      }),
      signal: AbortSignal.timeout(cfg.timeoutMs),
    });
  }

  private parse(
    data: {
      choices?: Array<{
        message?: {
          content?: string | null;
          reasoning?: string | null;
          reasoning_content?: string | null;
          tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>;
        };
      }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    },
    reverse: Map<string, string> = new Map(),
  ): LlmReply {
    const msg = data.choices?.[0]?.message;
    const usage =
      data.usage &&
      (data.usage.prompt_tokens !== undefined || data.usage.completion_tokens !== undefined)
        ? {
            inputTokens: Number(data.usage.prompt_tokens ?? 0),
            outputTokens: Number(data.usage.completion_tokens ?? 0),
          }
        : undefined;
    return {
      text: msg?.content ?? "",
      thinking: msg?.reasoning ?? msg?.reasoning_content ?? "",
      toolCalls: (msg?.tool_calls ?? []).map((c) => ({
        id: c.id,
        name: reverse.get(c.function.name) ?? c.function.name,
        ...parseToolArguments(c.function.arguments),
      })),
      ...(usage ? { usage } : {}),
    };
  }

  async chat(
    messages: LlmMessage[],
    tools: LlmToolSchema[],
    options: { toolChoice?: "auto" | "required" | "none"; maxTokens?: number } = {},
  ): Promise<LlmReply> {
    const cfg = llmConfig();
    if (!cfg.apiKey) {
      throw new AppError(
        "LLM_API_KEY kosong, pakai fallback deterministik.",
        503,
        "LLM_UPSTREAM_ERROR",
      );
    }
    if (!cfg.baseUrl) {
      throw new AppError("LLM_BASE_URL kosong untuk provider custom.", 503, "LLM_UPSTREAM_ERROR");
    }
    if (cfg.models.length === 0) {
      throw new AppError("LLM_MODEL kosong.", 503, "LLM_UPSTREAM_ERROR");
    }

    const { tools: wireTools, reverse } = toWireToolSchema(tools);
    let lastError = "LLM gagal: tidak ada model yang menjawab.";
    let rateLimited = false;
    // Kalau model utama kena rate limit atau error, coba model cadangan (murah/gratis)
    // sebelum menyerah ke fallback deterministik.
    for (let round = 0; round < 2; round++) {
      for (const model of cfg.models) {
        let res: Response;
        try {
          res = await this.post(cfg, model, messages, wireTools, options);
        } catch (error) {
          lastError = `LLM ${model} gagal: ${error instanceof Error ? error.message : String(error)}`;
          continue;
        }
        if (res.ok) {
          return this.parse(
            (await res.json()) as Parameters<OpenAiCompatibleClient["parse"]>[0],
            reverse,
          );
        }
        const detail = (await res.text()).slice(0, 300);
        if (res.status === 429) {
          rateLimited = true;
          lastError = `LLM ${model} kena rate limit (429): ${detail}`;
          continue;
        }
        lastError = `LLM ${model} HTTP ${res.status}: ${detail}`;
        // Kredensial salah: percuma lanjut ke model lain.
        if (res.status === 401 || res.status === 403) break;
      }
      if (!rateLimited) break;
      // Semua model kena 429: tunggu sebentar lalu coba sekali lagi.
      await new Promise((resolve) => setTimeout(resolve, 5_000 * (round + 1)));
    }
    if (rateLimited) {
      throw new RateLimitError("Semua model LLM kena rate limit provider. Coba lagi sebentar.");
    }
    throw new UpstreamError(lastError, "LLM_UPSTREAM_ERROR");
  }
}

/** Fake LLM deterministik buat test dan demo tanpa key. Handler menentukan tool call berikutnya. */
export class FakeLlmClient implements LlmClient {
  constructor(
    private handler: (messages: LlmMessage[], step: number, tools: LlmToolSchema[]) => LlmReply,
  ) {}
  private step = 0;
  async chat(messages: LlmMessage[], tools: LlmToolSchema[] = []): Promise<LlmReply> {
    return this.handler(messages, this.step++, tools);
  }
}
