import { Elysia } from "elysia";
import { answerGuideQuestion } from "../guide/knowledge";
import { checkInternalKey } from "../http/internal-key";
import { ok } from "../lib/response";
import { hasLlmKey, OpenAiCompatibleClient } from "../llm/client";
import { guideAskRequestSchema } from "../shared/schemas";

export const guideRoutes = new Elysia().post("/guide/ask", async ({ request, body }) => {
  checkInternalKey(request.headers);
  const input = guideAskRequestSchema.parse(body);
  const llm = hasLlmKey() ? new OpenAiCompatibleClient() : null;
  const result = await answerGuideQuestion(
    {
      question: input.question,
      role: input.role,
      currentPath: input.current_path,
      history: input.history,
    },
    llm,
  );
  return ok("Panduan Avisa berhasil dijawab.", {
    reply: result.reply,
    pose: result.pose,
    links: result.links,
    source: result.source,
  });
});
