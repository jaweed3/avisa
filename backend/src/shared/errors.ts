import type { FieldError } from "../lib/response";

export type ErrorCode =
  | "VALIDATION_ERROR"
  | "BAD_REQUEST"
  | "INVALID_ACCEPT_PRICE"
  | "EXCEEDED_OFFER_KG"
  | "AUDIO_FILE_REQUIRED"
  | "IMAGE_FILE_REQUIRED"
  | "UNAUTHENTICATED"
  | "INVALID_ACTOR_TOKEN"
  | "INVALID_WEBHOOK_SIGNATURE"
  | "FORBIDDEN_ROLE"
  | "FORBIDDEN_OFFER_OWNER"
  | "FORBIDDEN_DEAL_OWNER"
  | "PARTNER_NOT_LINKED"
  | "PARTNER_WA_MISSING"
  | "PARTNER_WA_UNVERIFIED"
  | "NOT_FOUND"
  | "BATCH_NOT_FOUND"
  | "ALLOCATION_NOT_FOUND"
  | "OFFER_NOT_FOUND"
  | "REQUEST_NOT_FOUND"
  | "DEAL_NOT_FOUND"
  | "PARTNER_NOT_FOUND"
  | "PHONE_ALREADY_USED"
  | "PELELANG_PHONE_NOT_FOUND"
  | "LAST_PELELANG_PHONE"
  | "INVITE_NOT_FOUND"
  | "INVITE_ALREADY_USED"
  | "INVITE_EXPIRED"
  | "OFFER_EXPIRED"
  | "INVITE_EMAIL_MISMATCH"
  | "USER_ALREADY_BOUND"
  | "APPROVAL_GATE_LOCKED"
  | "INVALID_STATE_TRANSITION"
  | "RATE_LIMITED"
  | "AUDIO_INVALID"
  | "IMAGE_INVALID"
  | "BUDGET_EXCEEDED"
  | "IDEMPOTENCY_CONFLICT"
  | "AGENT_DISABLED"
  | "AGENT_BUDGET_EXCEEDED"
  | "AGENT_TOOL_BUDGET_EXCEEDED"
  | "INSUFFICIENT_STOCK"
  | "CAPACITY_EXCEEDED"
  | "DAY_ALREADY_CLOSED"
  | "DEAL_ALREADY_SETTLED"
  | "ESCALATED_NEGOTIATION_LOCKED"
  | "LLM_RATE_LIMITED"
  | "INTERNAL_ERROR"
  | "LLM_UPSTREAM_ERROR"
  | "STT_UPSTREAM_ERROR"
  | "OCR_UPSTREAM_ERROR"
  | "AI_SERVICE_UNAVAILABLE"
  | "STORAGE_UNAVAILABLE"
  | "DATABASE_UNAVAILABLE";

/** Error yang punya makna HTTP dan kode mesin baku (api-spec/standards/error-codes.md). */
export class AppError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
    readonly code: ErrorCode = "BAD_REQUEST",
    readonly errors?: FieldError[],
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** Data yang dirujuk tidak ada. */
export class NotFoundError extends AppError {
  constructor(message: string, code: ErrorCode = "NOT_FOUND") {
    super(message, 404, code);
  }
}

/** Aksi bertabrakan dengan state sekarang: salah status, stok kurang, gate belum dibuka. */
export class ConflictError extends AppError {
  constructor(message: string, code: ErrorCode = "INVALID_STATE_TRANSITION") {
    super(message, 409, code);
  }
}

/** Sesi autentikasi tidak ada atau sudah kedaluwarsa. */
export class UnauthorizedError extends AppError {
  constructor(message = "Silakan login terlebih dahulu.", code: ErrorCode = "UNAUTHENTICATED") {
    super(message, 401, code);
  }
}

/** Aktor tidak berhak atas aksi atau data itu. */
export class ForbiddenError extends AppError {
  constructor(message: string, code: ErrorCode = "FORBIDDEN_ROLE") {
    super(message, 403, code);
  }
}

/** Rate limit / budget permintaan habis. */
export class RateLimitError extends AppError {
  constructor(
    message = "Terlalu banyak permintaan. Coba lagi sebentar lagi.",
    code: ErrorCode = "RATE_LIMITED",
  ) {
    super(message, 429, code);
  }
}

/** Layanan eksternal (mis. AI service atau DB) tidak tersedia. */
export class ServiceUnavailableError extends AppError {
  constructor(message: string, code: ErrorCode = "AI_SERVICE_UNAVAILABLE") {
    super(message, 503, code);
  }
}

/** Error dari upstream provider (LLM/STT). */
export class UpstreamError extends AppError {
  constructor(message: string, httpStatus: number, code: ErrorCode = "LLM_UPSTREAM_ERROR") {
    super(message, httpStatus, code);
  }
}

/** Input masuk akal sebagai tipe tapi melanggar aturan domain. */
export class ValidationError extends AppError {
  constructor(message: string, code: ErrorCode = "VALIDATION_ERROR", errors?: FieldError[]) {
    super(message, 400, code, errors);
  }
}
