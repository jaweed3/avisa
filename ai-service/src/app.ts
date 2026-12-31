import { cors } from "@elysiajs/cors";
import { Elysia } from "elysia";
import { ZodError } from "zod";
import { env } from "./config/env";
import { MAX_AUDIO_BYTES } from "./http/audio";
import { fail } from "./lib/response";
import { agentRoutes } from "./routes/agent.routes";
import { guideRoutes } from "./routes/guide.routes";
import { healthRoutes } from "./routes/health.routes";
import { intakeRoutes } from "./routes/intake.routes";
import { replyRoutes } from "./routes/reply.routes";
import { AppError } from "./shared/errors";

export { normalizeAudioMime } from "./http/audio";

/** Aplikasi HTTP ai-service: CORS, pemetaan error domain, lalu route per domain. */
export function createApp() {
  return new Elysia({ serve: { maxRequestBodySize: MAX_AUDIO_BYTES } })
    .use(
      cors({
        origin: env.CORS_ORIGINS,
        credentials: true,
        methods: ["GET", "POST", "OPTIONS"],
        allowedHeaders: ["Content-Type", "x-internal-key"],
      }),
    )
    .onError(({ error, set }) => {
      if (error instanceof AppError) {
        set.status = error.httpStatus;
        return fail(error.message, error.code, error.errors);
      }
      if (error instanceof ZodError) {
        set.status = 400;
        return fail(
          "Validasi gagal pada input yang dikirim.",
          "VALIDATION_ERROR",
          error.issues.map((issue) => ({
            field: issue.path.join(".") || "body",
            message: issue.message,
          })),
        );
      }
      console.error("[ai-service]", error instanceof Error ? error.name : "error");
      set.status = 500;
      return fail("Terjadi kesalahan internal pada ai-service.", "INTERNAL_ERROR");
    })
    .use(healthRoutes)
    .use(intakeRoutes)
    .use(replyRoutes)
    .use(guideRoutes)
    .use(agentRoutes);
}
