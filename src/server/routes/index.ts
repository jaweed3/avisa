import { Elysia } from "elysia";
import { runAgent } from "../../agent/loop";
import { tools } from "../../agent/tools";
import { pingDb } from "../../infra/db/client";
import { FakeLlmClient, hasLlmKey, OpenAiCompatibleClient } from "../../infra/llm/client";
import { GroqStt } from "../../infra/llm/stt";
import { getAgentLog, listTrace } from "../../modules/agent-log/service";
import {
  approveAllocation,
  confirmBatches,
  listSupply,
  planAllocation,
} from "../../modules/allocation/service";
import { listDeals, settleDeal } from "../../modules/deals/service";
import { listDemandBoard, savePartnerDemand } from "../../modules/demand/service";
import { parseIntake } from "../../modules/intake/service";
import { offerOutcomeMessage } from "../../modules/offers/outcome";
import { expireOffers, listOffers, respondOffer } from "../../modules/offers/service";
import { listPartners } from "../../modules/partners/service";
import { dailyReport } from "../../modules/reporting/service";
import { AppError } from "../../shared/errors";
import {
  confirmBatchesSchema,
  demandInputSchema,
  intakeSchema,
  planSchema,
  respondSchema,
  settleSchema,
} from "../../shared/schemas";

// Tanpa auth dulu (bagian B: Better Auth). Role demo dari header x-role / x-actor-id.
function actor(headers: Record<string, string | undefined>) {
  return {
    role: headers["x-role"] === "mitra" ? ("mitra" as const) : ("pelelang" as const),
    actorId: headers["x-actor-id"] ?? "pelelang-demo",
  };
}

export const routes = new Elysia()
  .onError(({ error, set }) => {
    set.status = error instanceof AppError ? error.httpStatus : 400;
    return { error: error instanceof Error ? error.message : String(error) };
  })
  .get("/api/health", async () => ({ ok: true, db: await pingDb(), llm: hasLlmKey() }))
  .get("/api/partners", () => listPartners())
  .post("/api/batches/intake", ({ body }) => parseIntake(intakeSchema.parse(body).text))
  .post("/api/batches/intake-audio", async ({ body }) => {
    const file = (body as { file?: File }).file;
    if (!file) throw new Error("Field file audio wajib ada.");
    const text = await new GroqStt().transcribe(file, file.name || "audio.webm");
    return { text, ...(await parseIntake(text)) };
  })
  .post("/api/batches", async ({ body }) => ({
    batches: await confirmBatches(confirmBatchesSchema.parse(body).batches),
  }))
  .get("/api/supply", async () => ({ items: await listSupply() }))
  .get("/api/demands", async () => ({ items: await listDemandBoard() }))
  .post("/api/demands", async ({ body }) => ({
    demand: await savePartnerDemand(demandInputSchema.parse(body)),
  }))
  .post("/api/allocations/plan", async ({ body }) => ({
    allocation: await planAllocation(planSchema.parse(body).batchIds),
  }))
  .post("/api/allocations/:id/approve", ({ params }) => approveAllocation(params.id))
  .get("/api/offers", ({ query }) =>
    listOffers(typeof query.partnerId === "string" ? query.partnerId : undefined),
  )
  .post("/api/offers/:id/respond", async ({ params, body, headers }) => {
    const a = actor(headers);
    const outcome = await respondOffer(
      params.id,
      respondSchema.parse(body),
      a.role === "mitra" ? a.actorId : undefined,
    );
    return {
      offer: { id: outcome.offerId, status: outcome.status },
      deal: outcome.status === "accepted" ? outcome.deal : null,
      next: offerOutcomeMessage(outcome),
      redistributed: outcome.status === "rejected" ? outcome.redistributed : null,
    };
  })
  .post("/api/offers/expire", () => expireOffers())
  .get("/api/deals", () => listDeals())
  .post("/api/deals/:id/settle", ({ params, body }) => {
    const input = settleSchema.parse(body);
    return settleDeal(params.id, input.actualKg, input.paidAmount);
  })
  .get("/api/reports/daily", () => dailyReport())
  .get("/api/agent/trace", async ({ query }) => {
    if (typeof query.allocationId === "string") return listTrace(query.allocationId);
    return getAgentLog(typeof query.runId === "string" ? query.runId : undefined);
  })
  .post("/api/agent/run", async ({ body, headers }) => {
    const goal = String((body as { goal?: string }).goal ?? "");
    if (!goal) throw new Error("Field goal wajib ada.");
    const a = actor(headers);
    const llm = hasLlmKey()
      ? new OpenAiCompatibleClient()
      : new FakeLlmClient(() => ({
          text: "LLM_API_KEY kosong, agent jalan lewat fallback deterministik di endpoint intake/nego.",
          toolCalls: [],
        }));
    const tasks = Array.isArray((body as { tasks?: unknown }).tasks)
      ? ((body as { tasks: Array<{ label: string; tool: string }> }).tasks ?? [])
      : undefined;
    return runAgent(goal, tools, llm, { ...a, runId: crypto.randomUUID() }, { tasks });
  });
