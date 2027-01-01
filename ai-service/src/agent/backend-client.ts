import { z } from "zod";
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

/**
 * Envelope backend divalidasi bentuknya, bukan dipercaya dari cast tipe.
 * `data` divalidasi terpisah memakai skema wajib dari pemanggil, jadi
 * respons yang berubah bentuk gagal tertutup (BACKEND_RESPONSE_INVALID)
 * alih-alih mengalir ke model sebagai angka karangan.
 */
const envelopeSchema = z
  .object({
    success: z.boolean(),
    message: z.string().optional(),
    code: z.string().optional(),
    data: z.unknown().optional(),
    errors: z
      .array(z.object({ field: z.string(), message: z.string() }).passthrough())
      .optional()
      .catch(undefined),
  })
  .passthrough();

type BackendEnvelope = z.infer<typeof envelopeSchema>;

export interface BackendRequestOptions<T> {
  method?: "GET" | "POST" | "PATCH";
  body?: unknown;
  /** Cookie session asli pelelang/mitra yang diteruskan apa adanya ke backend. */
  cookie?: string;
  /** Token aktor jarak pendek (kanal WhatsApp): identitas aktor tanpa cookie sesi. */
  actorToken?: string;
  /** Id run agent untuk korelasi audit (header x-agent-run-id), bukan autentikasi. */
  runId?: string;
  /** Skema data yang diharapkan; wajib supaya tidak ada respons tanpa validasi. */
  schema: z.ZodType<T>;
  /** Batas waktu khusus panggilan ini; default dari BACKEND_TIMEOUT_MS. */
  timeoutMs?: number;
}

function resolveTimeoutMs(requested: number | undefined): number {
  if (requested !== undefined && Number.isFinite(requested) && requested > 0) {
    return Math.floor(requested);
  }
  const configured = env.BACKEND_TIMEOUT_MS;
  return Number.isFinite(configured) && configured > 0 ? configured : 15_000;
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
  // Status sukses HTTP tapi envelope menyatakan gagal bukan error 2xx:
  // perlakukan sebagai kegagalan backend (502), bukan meneruskan 200.
  const httpStatus = status >= 400 && status <= 599 ? status : 502;
  return new AppError(fallback, httpStatus, code ?? "BACKEND_ERROR", errors);
}

function invalidResponse(path: string): ValidationError {
  return new ValidationError(
    `Respons backend untuk ${path} tidak sesuai bentuk yang diharapkan.`,
    "BACKEND_RESPONSE_INVALID",
  );
}

/**
 * Klien HTTP ke backend utama Avisa. Satu-satunya jalan tool agent menyentuh
 * domain: ai-service tidak pernah mengakses database langsung.
 * Setiap panggilan dibatasi timeout dan responsnya divalidasi skema.
 */
export async function callBackend<T>(path: string, options: BackendRequestOptions<T>): Promise<T> {
  // Fail-closed: hanya path internal backend, bukan URL bebas dari input.
  if (!path.startsWith("/api/")) {
    throw new ValidationError(`Path backend tidak sah: ${path}.`, "BACKEND_PATH_INVALID");
  }
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.cookie) headers.cookie = options.cookie;
  if (options.actorToken) headers["x-actor-token"] = options.actorToken;
  if (options.runId) headers["x-agent-run-id"] = options.runId;

  const timeoutMs = resolveTimeoutMs(options.timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${env.BACKEND_URL}${path}`, {
      method: options.method ?? "GET",
      headers,
      signal: AbortSignal.timeout(timeoutMs),
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch (error) {
    const timedOut =
      error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    console.warn(
      `callBackend ${path} gagal:`,
      error instanceof Error ? error.message : String(error),
    );
    throw new AppError(
      timedOut
        ? `Backend tidak menjawab dalam ${timeoutMs} ms.`
        : `Backend tidak dapat dihubungi di ${env.BACKEND_URL}.`,
      503,
      "BACKEND_UNAVAILABLE",
    );
  }

  let envelope: BackendEnvelope | null = null;
  try {
    const parsed = envelopeSchema.safeParse(await response.json());
    envelope = parsed.success ? parsed.data : null;
  } catch {
    envelope = null;
  }
  if (!response.ok || !envelope?.success) {
    throw errorFromBackend(
      response.status,
      envelope?.message ?? `Backend ${path} gagal (${response.status}).`,
      envelope?.code,
      envelope?.errors,
    );
  }
  if (envelope.data === undefined) throw invalidResponse(path);
  const data = options.schema.safeParse(envelope.data);
  if (!data.success) throw invalidResponse(path);
  return data.data;
}
