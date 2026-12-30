import { cors } from "@elysiajs/cors";
import { Elysia } from "elysia";
import { ZodError } from "zod";
import { env } from "./config/env";
import { getAuth } from "./lib/auth";
import { apiRoutes } from "./routes";
import { AppError } from "./shared/errors";

export function createApp() {
  return new Elysia()
    .use(
      cors({
        origin: env.CORS_ORIGINS,
        credentials: true,
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization"],
      }),
    )
    .onError(({ error, set }) => {
      if (error instanceof AppError) {
        set.status = error.httpStatus;
        return { error: error.message };
      }
      if (error instanceof ZodError) {
        set.status = 400;
        return { error: error.issues.map((issue) => issue.message).join("; ") };
      }
      const message = error instanceof Error ? error.message : String(error);
      set.status = 400;
      return { error: message };
    })
    .all("/api/auth/*", ({ request }) => getAuth().handler(request))
    .use(apiRoutes);
}
