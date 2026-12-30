import { env } from "../config/env";
import { ServiceUnavailableError } from "../shared/errors";
import type { BatchInput } from "../shared/schemas";

export interface IntakeParseResponse {
  batches: BatchInput[];
  warnings: string[];
  source: "llm" | "fallback";
}

export interface IntakeAudioResponse extends IntakeParseResponse {
  text: string;
}

export interface ParsedPartnerReply {
  action: "accept" | "reject" | "negotiate";
  pricePerKg?: number;
  kg?: number;
}

export interface AgentRunPayload {
  goal: string;
  role: "pelelang" | "mitra" | "agent";
  actorId: string;
  runId: string;
  tasks?: Array<{ label: string; tool: string }>;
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
    );
  }
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new ServiceUnavailableError(
      data.error ?? `AI service ${path} mengembalikan status ${response.status}.`,
    );
  }
  return data;
}

export async function checkAiHealth(): Promise<{ ok: boolean; llm: boolean }> {
  try {
    const response = await fetch(`${env.AI_SERVICE_URL}/health`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) return { ok: false, llm: false };
    const data = (await response.json()) as { ok?: boolean; llm?: boolean };
    return { ok: Boolean(data.ok), llm: Boolean(data.llm) };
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

export async function parsePartnerReply(
  text: string,
  referencePricePerKg?: number,
): Promise<ParsedPartnerReply | null> {
  const data = await requestAi<{ reply: ParsedPartnerReply | null }>("/reply/parse", {
    method: "POST",
    headers: internalHeaders("application/json"),
    body: JSON.stringify({ text, referencePricePerKg }),
  });
  return data.reply;
}

export async function runAgentTask(payload: AgentRunPayload): Promise<unknown> {
  return requestAi<unknown>("/agent/run", {
    method: "POST",
    headers: internalHeaders("application/json"),
    body: JSON.stringify(payload),
  });
}
