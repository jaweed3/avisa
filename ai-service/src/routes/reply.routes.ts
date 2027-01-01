import { Elysia } from "elysia";
import { checkInternalKey } from "../http/internal-key";
import { ok } from "../lib/response";
import { hasLlmKey } from "../llm/client";
import { parseReply } from "../reply/parse";
import { replyParseRequestSchema } from "../shared/schemas";

export const replyRoutes = new Elysia().post("/reply/parse", async ({ request, body }) => {
  checkInternalKey(request.headers);
  const input = replyParseRequestSchema.parse(body);
  const parsed = await parseReply(input.text, {
    referencePricePerKg: input.reference_price_per_kg,
  });
  const reply = parsed
    ? {
        action: parsed.action,
        ...(parsed.pricePerKg !== undefined ? { price_per_kg: parsed.pricePerKg } : {}),
        ...(parsed.kg !== undefined ? { kg: parsed.kg } : {}),
        ...(parsed.clarify ? { clarify: true } : {}),
      }
    : null;
  return ok(
    reply
      ? "Balasan mitra berhasil dipahami."
      : "Balasan mitra tidak dapat dikenali secara meyakinkan.",
    {
      reply,
      source: hasLlmKey() ? "llm" : "fallback",
    },
  );
});
