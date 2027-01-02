import { Elysia } from "elysia";
import { parseIntakeAudio, parseIntakeImage, parseIntakeText } from "../infra/ai-client";
import { loadBatchPhoto, storeBatchPhoto } from "../modules/batches/photos";
import { auditContext } from "../lib/audit";
import { requireRole } from "../lib/auth-guard";
import {
  httpConfirmBatchesSchema,
  httpIntakeSchema,
  httpUpdateBatchSchema,
  toBatchInput,
} from "../lib/http-schemas";
import { enforceActorRate } from "../lib/rate-limit-policy";
import { ok } from "../lib/response";
import {
  serializeBatch,
  serializeRedistributedOffer,
  serializeSupplyItem,
} from "../lib/serializers";
import {
  confirmBatches,
  deleteBatch,
  downgradeBatch,
  listSupply,
  updateBatch,
} from "../modules/allocation/service";
import { ValidationError } from "../shared/errors";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const AUDIO_TYPES = new Set([
  "audio/webm",
  "video/webm",
  "audio/ogg",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/mp4",
  "audio/m4a",
]);

export const batchesRoutes = new Elysia()
  .post("/batches/intake", async ({ request, body }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    enforceActorRate(actor, "intake");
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
    const actor = await requireRole(request.headers, ["pelelang"]);
    enforceActorRate(actor, "intake");
    const file = (body as { file?: File } | null)?.file;
    if (!file) throw new ValidationError("Field file audio wajib ada.", "AUDIO_FILE_REQUIRED");
    if (file.size > MAX_AUDIO_BYTES) {
      throw new ValidationError("Ukuran audio melebihi batas 10 MB.", "AUDIO_INVALID", [
        { field: "file", message: "Ukuran audio maksimal 10 MB." },
      ]);
    }
    const baseMime = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
    if (baseMime && !AUDIO_TYPES.has(baseMime)) {
      throw new ValidationError(
        `Tipe audio ${file.type} tidak didukung (gunakan webm/ogg/mpeg/wav/mp4).`,
        "AUDIO_INVALID",
        [{ field: "file", message: "Format audio tidak didukung." }],
      );
    }
    const result = await parseIntakeAudio(file);
    return ok("Audio berhasil ditranskripsi dan diekstrak.", {
      text: result.text,
      batches: result.batches,
      warnings: result.warnings,
      source: result.source,
    });
  })
  .post("/batches/intake-image", async ({ request, body }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    enforceActorRate(actor, "intake");
    const file = (body as { file?: File } | null)?.file;
    if (!file) throw new ValidationError("Field file gambar wajib ada.", "IMAGE_FILE_REQUIRED");
    if (file.size > MAX_IMAGE_BYTES) {
      throw new ValidationError("Ukuran gambar melebihi batas 10 MB.", "IMAGE_INVALID", [
        { field: "file", message: "Ukuran gambar maksimal 10 MB." },
      ]);
    }
    const baseMime = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
    if (baseMime && !IMAGE_TYPES.has(baseMime)) {
      throw new ValidationError(
        `Tipe gambar ${file.type} tidak didukung (gunakan jpeg/png/webp).`,
        "IMAGE_INVALID",
        [{ field: "file", message: "Format gambar tidak didukung." }],
      );
    }
    const result = await parseIntakeImage(file);
    return ok("Gambar berhasil diekstrak.", {
      text: result.text,
      batches: result.batches,
      warnings: result.warnings,
      source: result.source,
    });
  })
  .post("/batches/photos", async ({ request, body, set }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    enforceActorRate(actor, "intake");
    const stored = await storeBatchPhoto((body as { file?: File } | null)?.file);
    set.status = 201;
    return ok("Foto batch berhasil diunggah.", { key: stored.key, url: stored.url });
  })
  .get("/batches/photos/:date/:filename", async ({ request, params }) => {
    await requireRole(request.headers, ["pelelang", "mitra"]);
    const photo = await loadBatchPhoto(params.date, params.filename);
    return new Response(photo.bytes, {
      status: 200,
      headers: {
        "Content-Type": photo.contentType,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  })
  .post("/batches", async ({ request, body, set }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const parsed = httpConfirmBatchesSchema.parse(body);
    const created = await confirmBatches(
      parsed.batches.map(toBatchInput),
      auditContext(request, actor),
    );
    set.status = 201;
    return ok(`${created.length} batch berhasil dikonfirmasi.`, {
      batches: created.map(serializeBatch),
    });
  })
  .patch("/batches/:id", async ({ request, params, body }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const parsed = httpUpdateBatchSchema.parse(body);
    const updated = await updateBatch(
      params.id,
      {
        species: parsed.species,
        kg: parsed.kg,
        ice: parsed.ice,
        askPricePerKg: parsed.ask_price_per_kg,
        originLabel: parsed.origin_label,
        conditionNote: parsed.condition_note,
        photos: parsed.photos,
      },
      auditContext(request, actor),
    );
    return ok("Data batch berhasil diperbarui.", {
      batch: serializeBatch(updated),
    });
  })
  .delete("/batches/:id", async ({ request, params }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const deleted = await deleteBatch(params.id, auditContext(request, actor));
    return ok("Batch berhasil dihapus.", deleted);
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
    const actor = await requireRole(request.headers, ["pelelang"]);
    const result = await downgradeBatch(params.id, auditContext(request, actor));
    return ok("Grade batch diturunkan; penawaran aktif dialihkan ke pengolah.", {
      batch: serializeBatch(result.batch),
      expired_offers: result.expiredOffers,
      redistributed: result.redistributed.map(serializeRedistributedOffer),
    });
  });
