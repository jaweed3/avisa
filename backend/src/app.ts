import { cors } from "@elysiajs/cors";
import { Elysia } from "elysia";
import { ZodError } from "zod";
import { env } from "./config/env";
import { getAuth } from "./lib/auth";
import { fail } from "./lib/response";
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
      console.error("[backend]", error);
      set.status = 500;
      return fail("Terjadi kesalahan internal pada server.", "INTERNAL_ERROR");
    })
    .all("/api/auth/*", ({ request }) => getAuth().handler(request))
    .use(apiRoutes);
}
