import { Elysia } from "elysia";
import { env } from "../config/env";
import { ok } from "../lib/response";
import { hasLlmKey } from "../llm/client";
import { llmConfig } from "../llm/config";
import { sttStatus } from "../llm/stt";

export const healthRoutes = new Elysia().get("/health", () => {
  const llmAvailable = hasLlmKey();
  const cfg = llmConfig();
  const stt = sttStatus();
  return ok(
    llmAvailable ? "AI service aktif." : "AI service aktif dalam mode cadangan deterministik.",
    {
      service: "ai-service",
      llm_available: llmAvailable,
      internal_key_required: Boolean(env.AI_SERVICE_KEY),
      provider: cfg.provider,
      model: cfg.model,
      fallback_models: cfg.models.slice(1),
      stt_provider: stt.provider,
      stt_model: stt.model,
    },
  );
});
