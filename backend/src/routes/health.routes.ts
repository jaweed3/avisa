import { Elysia } from "elysia";
import { pingDb } from "../db/client";
import { checkAiHealth } from "../infra/ai-client";

export const healthRoutes = new Elysia().get("/health", async () => {
  const [db, ai] = await Promise.all([pingDb(), checkAiHealth()]);
  return { ok: true, db, aiService: ai.ok, llm: ai.llm };
});
