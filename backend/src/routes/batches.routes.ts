import { Elysia } from "elysia";
import { parseIntakeAudio, parseIntakeText } from "../infra/ai-client";
import { requireRole } from "../lib/auth-guard";
import { httpConfirmBatchesSchema, httpIntakeSchema, toBatchInput } from "../lib/http-schemas";
import { ok } from "../lib/response";
import {
  serializeBatch,
  serializeRedistributedOffer,
  serializeSupplyItem,
} from "../lib/serializers";
import { confirmBatches, downgradeBatch, listSupply } from "../modules/allocation/service";
import { ValidationError } from "../shared/errors";

export const batchesRoutes = new Elysia()
  .post("/batches/intake", async ({ request, body }) => {
    await requireRole(request.headers, ["pelelang"]);
    const result = await parseIntakeText(httpIntakeSchema.parse(body).text);
    const message =
      result.source === "fallback"
        ? "Hasil ekstraksi dari mode cadangan deterministik."
        : "Hasil ekstraksi batch siap diperiksa pelelang.";
    return ok(message, {
      batches: result.batches,
      warnings: result.warnings,
      source: result.source,
    });
  })
  .post("/batches/intake-audio", async ({ request, body }) => {
    await requireRole(request.headers, ["pelelang"]);
    const file = (body as { file?: File } | null)?.file;
    if (!file) throw new ValidationError("Field file audio wajib ada.", "AUDIO_FILE_REQUIRED");
    const result = await parseIntakeAudio(file);
    return ok("Audio berhasil ditranskripsi dan diekstrak.", {
      text: result.text,
      batches: result.batches,
      warnings: result.warnings,
      source: result.source,
    });
  })
  .post("/batches", async ({ request, body, set }) => {
    await requireRole(request.headers, ["pelelang"]);
    const parsed = httpConfirmBatchesSchema.parse(body);
    const created = await confirmBatches(parsed.batches.map(toBatchInput));
    set.status = 201;
    return ok(`${created.length} batch berhasil dikonfirmasi.`, {
      batches: created.map(serializeBatch),
    });
  })
  .get("/supply", async ({ request }) => {
    await requireRole(request.headers, ["pelelang"]);
    const now = new Date();
    const items = await listSupply(now);
    return ok("Daftar supply hari ini berhasil dimuat.", {
      items: items.map((item) => serializeSupplyItem(item, now)),
    });
  })
  .post("/batches/:id/downgrade", async ({ request, params }) => {
    await requireRole(request.headers, ["pelelang"]);
    const result = await downgradeBatch(params.id);
    return ok("Grade batch diturunkan; penawaran aktif dialihkan ke pengolah.", {
      batch: serializeBatch(result.batch),
      expired_offers: result.expiredOffers,
      redistributed: result.redistributed.map(serializeRedistributedOffer),
    });
  });
