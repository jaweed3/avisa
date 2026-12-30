import { Elysia } from "elysia";
import { GroqStt } from "../infra/llm/stt";
import { requireRole } from "../lib/auth-guard";
import { confirmBatches, listSupply } from "../modules/allocation/service";
import { parseIntake } from "../modules/intake/service";
import { ValidationError } from "../shared/errors";
import { confirmBatchesSchema, intakeSchema } from "../shared/schemas";

export const batchesRoutes = new Elysia()
  .post("/batches/intake", async ({ request, body }) => {
    await requireRole(request.headers, ["pelelang"]);
    return parseIntake(intakeSchema.parse(body).text);
  })
  .post("/batches/intake-audio", async ({ request, body }) => {
    await requireRole(request.headers, ["pelelang"]);
    const file = (body as { file?: File } | null)?.file;
    if (!file) throw new ValidationError("Field file audio wajib ada.");
    const text = await new GroqStt().transcribe(file, file.name || "audio.webm");
    return { text, ...(await parseIntake(text)) };
  })
  .post("/batches", async ({ request, body }) => {
    await requireRole(request.headers, ["pelelang"]);
    return { batches: await confirmBatches(confirmBatchesSchema.parse(body).batches) };
  })
  .get("/supply", async ({ request }) => {
    await requireRole(request.headers, ["pelelang"]);
    return { items: await listSupply() };
  });
