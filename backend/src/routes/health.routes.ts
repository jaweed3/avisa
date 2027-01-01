import { Elysia } from "elysia";
import { pingDb } from "../db/client";
import { checkAiHealth } from "../infra/ai-client";
import { pingS3 } from "../infra/s3";
import { googleOAuthEnabled } from "../lib/auth";
import { ok } from "../lib/response";
import { ServiceUnavailableError } from "../shared/errors";

export const healthRoutes = new Elysia().get("/health", async () => {
  const [db, ai, storage] = await Promise.all([pingDb(), checkAiHealth(), pingS3()]);
  if (!db) {
    throw new ServiceUnavailableError(
      "Database MySQL sedang tidak tersedia.",
      "DATABASE_UNAVAILABLE",
    );
  }
  return ok(
    ai.ok
      ? "Server backend berjalan normal."
      : "Server backend berjalan; ai-service belum terhubung.",
    {
      db,
      ai_service: ai.ok,
      llm: ai.llm,
      google_oauth: googleOAuthEnabled(),
      storage,
    },
  );
});
