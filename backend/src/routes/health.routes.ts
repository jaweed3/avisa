import { Elysia } from "elysia";
import { pingDb } from "../db/client";
import { hasLlmKey } from "../infra/llm/client";

export const healthRoutes = new Elysia().get("/health", async () => ({
  ok: true,
  db: await pingDb(),
  llm: hasLlmKey(),
}));
