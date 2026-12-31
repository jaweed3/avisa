import { Elysia } from "elysia";
import { z } from "zod";
import { askGuide } from "../infra/ai-client";
import { getAuth } from "../lib/auth";
import { normalizeRole } from "../lib/auth-guard";
import { consumeRateLimit } from "../lib/rate-limit";
import { RATE_LIMITS } from "../lib/rate-limit-policy";
import { ok } from "../lib/response";

const httpGuideAskSchema = z
  .object({
    question: z.string().trim().min(2, "Pertanyaan minimal 2 karakter.").max(500),
    current_path: z.string().max(120).default("/"),
    history: z
      .array(
        z
          .object({
            role: z.enum(["user", "assistant"]),
            content: z.string().max(400),
          })
          .strict(),
      )
      .max(6)
      .optional(),
  })
  .strict();

function resolveClientIp(headers: Headers): string {
  const fwd = headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]?.trim() || "local";
  return headers.get("x-real-ip")?.trim() || "local";
}

export const guideRoutes = new Elysia().post("/guide/ask", async ({ request, body }) => {
  const parsed = httpGuideAskSchema.parse(body);

  // Peran ditentukan murni di server dari session Better Auth (bila ada), bukan dari body klien.
  let role: "public" | "pelelang" | "mitra" = "public";
  let rateKey = `guide:public:${resolveClientIp(request.headers)}`;
  try {
    const session = await getAuth().api.getSession({ headers: request.headers });
    if (session?.user) {
      const user = session.user as { id: string; role?: string | null };
      role = normalizeRole(user.role);
      rateKey = `guide:${role}:${user.id}`;
    }
  } catch {
    role = "public";
  }

  consumeRateLimit(
    rateKey,
    RATE_LIMITS.guide.limit,
    RATE_LIMITS.guide.windowMs,
    "Terlalu banyak pertanyaan ke pemandu Avisa. Tunggu sebentar lalu coba lagi.",
  );

  const result = await askGuide({
    question: parsed.question,
    role,
    current_path: parsed.current_path,
    history: parsed.history,
  });

  return ok("Panduan Avisa berhasil dijawab.", result);
});
