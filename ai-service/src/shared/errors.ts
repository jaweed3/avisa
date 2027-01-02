import type { FieldError } from "../lib/response";

/** Error domain dengan makna HTTP dan kode mesin baku (api-spec/standards/error-codes.md). */
export class AppError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
    readonly code: string = "BAD_REQUEST",
    readonly errors?: FieldError[],
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class NotFoundError extends AppError {
  constructor(message: string, code = "NOT_FOUND") {
    super(message, 404, code);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, code = "INVALID_STATE_TRANSITION") {
    super(message, 409, code);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Autentikasi diperlukan.") {
    super(message, 401, "UNAUTHENTICATED");
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string, code = "INVALID_INTERNAL_KEY") {
    super(message, 403, code);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, code = "VALIDATION_ERROR", errors?: FieldError[]) {
    super(message, 400, code, errors);
  }
}

export class RateLimitError extends AppError {
  constructor(message = "Kuota LLM sementara habis. Coba beberapa saat lagi.") {
    super(message, 429, "LLM_RATE_LIMITED");
  }
}

export class UpstreamError extends AppError {
  constructor(
    message: string,
    code: "LLM_UPSTREAM_ERROR" | "STT_UPSTREAM_ERROR" | "OCR_UPSTREAM_ERROR" = "LLM_UPSTREAM_ERROR",
  ) {
    super(message, 502, code);
  }
}
