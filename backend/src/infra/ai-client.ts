import { env } from "../config/env";
import { ServiceUnavailableError, UpstreamError, type ErrorCode } from "../shared/errors";
import type { BatchInput } from "../shared/schemas";

interface AiEnvelope<T> {
  success: boolean;
  message: string;
  data?: T;
  code?: ErrorCode;
}

export interface IntakeParseResponse {
  batches: BatchInput[];
  warnings: string[];
  source: "llm" | "fallback";
}

export interface IntakeAudioResponse extends IntakeParseResponse {
  text: string;
}

export interface IntakeImageResponse extends IntakeParseResponse {
  text: string;
}

export interface ParsedPartnerReply {
  action: "accept" | "reject" | "negotiate";
  pricePerKg?: number;
  kg?: number;
  /** Harga belum jelas: tanya satu pertanyaan, jangan proses deal/nego. */
  clarify?: boolean;
}

export interface AgentRunPayload {
  goal: string;
  role: "pelelang" | "mitra" | "agent";
  actor_id: string;
  run_id: string;
  tasks?: Array<{ label: string; tool: string }>;
  /** Token aktor jarak pendek untuk kanal non-cookie (mis. WhatsApp). */
  actor_token?: string;
  /** Riwayat percakapan kanal chat (mis. WA) sebagai konteks multi-turn. */
  history?: Array<{ role: "user" | "assistant"; content: string }>;
}

export interface AgentRunTraceRecord {
  step: number;
  tool: string;
  thinking: string;
  input: unknown;
  output: string;
  kind?: string;
  errorCode?: string | null;
}

export interface AgentRunResult {
  run_id: string;
  steps: number;
  text: string;
  source: "llm" | "fallback";
  tasks: Array<{ label: string; tool: string; status: string }>;
  usage?: { input_tokens: number; output_tokens: number };
  trace: AgentRunTraceRecord[];
}

export interface GuideAskPayload {
  question: string;
  role: "public" | "pelelang" | "mitra";
  current_path: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
}

export interface GuideAskResult {
  reply: string;
  pose: string;
  links: Array<{ path: string; label: string }>;
  source: "llm" | "fallback";
}

function internalHeaders(contentType?: string): Record<string, string> {
  const headers: Record<string, string> = {};
  if (contentType) headers["Content-Type"] = contentType;
  if (env.AI_SERVICE_KEY) headers["x-internal-key"] = env.AI_SERVICE_KEY;
  return headers;
}

async function requestAi<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${env.AI_SERVICE_URL}${path}`, init);
  } catch {
    throw new ServiceUnavailableError(
      `AI service tidak dapat dihubungi di ${env.AI_SERVICE_URL}. Pastikan ai-service sudah berjalan.`,
      "AI_SERVICE_UNAVAILABLE",
    );
  }
  const envelope = (await response.json()) as AiEnvelope<T>;
  if (!response.ok || !envelope.success || envelope.data === undefined) {
    if (response.status === 429 || response.status === 502) {
      throw new UpstreamError(
        envelope.message || `AI service ${path} mengembalikan status ${response.status}.`,
        response.status,
        envelope.code ?? (response.status === 429 ? "LLM_RATE_LIMITED" : "LLM_UPSTREAM_ERROR"),
      );
    }
    throw new ServiceUnavailableError(
      envelope.message || `AI service ${path} mengembalikan status ${response.status}.`,
      "AI_SERVICE_UNAVAILABLE",
    );
  }
  return envelope.data;
}

export async function checkAiHealth(): Promise<{ ok: boolean; llm: boolean }> {
  try {
    const response = await fetch(`${env.AI_SERVICE_URL}/health`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) return { ok: false, llm: false };
    const envelope = (await response.json()) as AiEnvelope<{ llm_available?: boolean }>;
    return { ok: Boolean(envelope.success), llm: Boolean(envelope.data?.llm_available) };
  } catch {
    return { ok: false, llm: false };
  }
}

export async function parseIntakeText(text: string): Promise<IntakeParseResponse> {
  return requestAi<IntakeParseResponse>("/intake/parse", {
    method: "POST",
    headers: internalHeaders("application/json"),
    body: JSON.stringify({ text }),
  });
}

export async function parseIntakeAudio(file: File): Promise<IntakeAudioResponse> {
  const form = new FormData();
  form.append("file", file, file.name || "audio.webm");
  return requestAi<IntakeAudioResponse>("/intake/audio", {
    method: "POST",
    headers: internalHeaders(),
    body: form,
  });
}

export async function parseIntakeImage(file: File): Promise<IntakeImageResponse> {
  const form = new FormData();
  form.append("file", file, file.name || "nota.jpg");
  return requestAi<IntakeImageResponse>("/intake/image", {
    method: "POST",
    headers: internalHeaders(),
    body: form,
  });
}

export async function parsePartnerReply(
  text: string,
  referencePricePerKg?: number,
): Promise<ParsedPartnerReply | null> {
  const data = await requestAi<{
    reply: {
      action: "accept" | "reject" | "negotiate";
      price_per_kg?: number;
      kg?: number;
      clarify?: boolean;
    } | null;
  }>("/reply/parse", {
    method: "POST",
    headers: internalHeaders("application/json"),
    body: JSON.stringify({ text, reference_price_per_kg: referencePricePerKg }),
  });
  if (!data.reply) return null;
  return {
    action: data.reply.action,
    ...(data.reply.price_per_kg !== undefined ? { pricePerKg: data.reply.price_per_kg } : {}),
    ...(data.reply.kg !== undefined ? { kg: data.reply.kg } : {}),
    ...(data.reply.clarify ? { clarify: true } : {}),
  };
}

export async function askGuide(payload: GuideAskPayload): Promise<GuideAskResult> {
  return requestAi<GuideAskResult>("/guide/ask", {
    method: "POST",
    headers: internalHeaders("application/json"),
    body: JSON.stringify(payload),
  });
}

export async function runAgentTask(
  payload: AgentRunPayload,
  cookie?: string,
): Promise<AgentRunResult> {
  return requestAi<AgentRunResult>("/agent/run", {
    method: "POST",
    headers: {
      ...internalHeaders("application/json"),
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(payload),
  });
}
