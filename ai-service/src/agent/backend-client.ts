import { env } from "../config/env";
import type { FieldError } from "../lib/response";
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  UnauthorizedError,
  ValidationError,
} from "../shared/errors";

interface BackendEnvelope<T> {
  success: boolean;
  message: string;
  code?: string;
  data?: T;
  errors?: FieldError[];
}

const BACKEND_TIMEOUT_MS = 15_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseEnvelope<T>(value: unknown): BackendEnvelope<T> | null {
  if (!isRecord(value) || typeof value.success !== "boolean") return null;
  return {
    success: value.success,
    message: typeof value.message === "string" ? value.message : "",
    ...(typeof value.code === "string" ? { code: value.code } : {}),
    ...("data" in value ? { data: value.data as T } : {}),
    ...(Array.isArray(value.errors) ? { errors: value.errors as FieldError[] } : {}),
  };
}

export interface BackendRequestOptions {
  method?: "GET" | "POST" | "PATCH";
  body?: unknown;
  /** Cookie session asli pelelang/mitra yang diteruskan apa adanya ke backend. */
  cookie?: string;
  /** Token aktor jarak pendek (kanal WhatsApp): identitas aktor tanpa cookie sesi. */
  actorToken?: string;
  /** Id run agent untuk korelasi audit (header x-agent-run-id), bukan autentikasi. */
  runId?: string;
}

/** Status backend dipetakan ke error domain ai-service supaya loop memperlakukan
 * penolakan guardrail (403/409) sebagai umpan balik untuk model, bukan crash. */
function errorFromBackend(
  status: number,
  message: string,
  code: string | undefined,
  errors?: FieldError[],
): AppError {
  const fallback = message || `Backend mengembalikan status ${status}.`;
  if (status === 400) return new ValidationError(fallback, code ?? "VALIDATION_ERROR", errors);
  if (status === 401) return new UnauthorizedError(fallback);
  if (status === 403) return new ForbiddenError(fallback, code ?? "FORBIDDEN_ROLE");
  if (status === 404) return new NotFoundError(fallback, code ?? "NOT_FOUND");
  if (status === 409) return new ConflictError(fallback, code ?? "INVALID_STATE_TRANSITION");
  if (status === 429) return new RateLimitError(fallback);
  return new AppError(fallback, status, code ?? "BACKEND_ERROR", errors);
}

/**
 * Klien HTTP ke backend utama Avisa. Satu-satunya jalan tool agent menyentuh
 * domain: ai-service tidak pernah mengakses database langsung.
 */
export async function callBackend<T>(
  path: string,
  options: BackendRequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.cookie) headers.cookie = options.cookie;
  if (options.actorToken) headers["x-actor-token"] = options.actorToken;
  if (options.runId) headers["x-agent-run-id"] = options.runId;

  let response: Response;
  try {
    response = await fetch(`${env.BACKEND_URL}${path}`, {
      method: options.method ?? "GET",
      headers,
      signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch (error) {
    console.warn(
      `callBackend ${path} gagal:`,
      error instanceof Error ? error.message : String(error),
    );
    throw new AppError(
      `Backend tidak dapat dihubungi di ${env.BACKEND_URL}.`,
      503,
      "BACKEND_UNAVAILABLE",
    );
  }

  let envelope: BackendEnvelope<T> | null = null;
  try {
    envelope = parseEnvelope<T>(await response.json());
  } catch {
    envelope = null;
  }
  if (!response.ok || !envelope?.success || envelope.data === undefined) {
    throw errorFromBackend(
      response.status,
      envelope?.message ?? `Backend ${path} gagal (${response.status}).`,
      envelope?.code,
      envelope?.errors,
    );
  }
  return envelope.data;
}
