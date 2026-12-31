import { Elysia } from "elysia";
import { parseIntakeAudio, parseIntakeText } from "../infra/ai-client";
import {
  describeS3Error,
  downloadObject,
  ensureBucketExists,
  isS3Configured,
  objectExists,
  uploadObject,
} from "../infra/s3";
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
import {
  AppError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from "../shared/errors";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PHOTO_NAME_RE = /^[a-zA-Z0-9-]+\.(jpg|jpeg|png|webp)$/;
const PHOTO_MIME_TO_EXT = new Map<string, string>([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);
const PHOTO_EXT_TO_MIME = new Map<string, string>([
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["png", "image/png"],
  ["webp", "image/webp"],
]);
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

function detectImageExt(bytes: Uint8Array): "jpg" | "png" | "webp" | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }
  return null;
}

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
  .post("/batches/photos", async ({ request, body, set }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    enforceActorRate(actor, "intake");
    const file = (body as { file?: File } | null)?.file;
    if (!file) {
      throw new ValidationError("Field file foto wajib ada.", "VALIDATION_ERROR", [
        { field: "file", message: "Pilih file foto JPG, PNG, atau WebP." },
      ]);
    }
    if (file.size === 0 || file.size > MAX_PHOTO_BYTES) {
      throw new ValidationError("Ukuran foto maksimal 5 MB.", "VALIDATION_ERROR", [
        { field: "file", message: "Ukuran foto harus antara 1 byte hingga 5 MB." },
      ]);
    }
    const ext = PHOTO_MIME_TO_EXT.get(file.type);
    if (!ext) {
      throw new ValidationError(
        `Tipe foto ${file.type || "kosong"} tidak didukung (gunakan JPG, PNG, atau WebP).`,
        "VALIDATION_ERROR",
        [{ field: "file", message: "Format foto hanya mendukung JPG, PNG, atau WebP." }],
      );
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const detected = detectImageExt(bytes);
    if (!detected || detected !== ext) {
      throw new ValidationError(
        "Isi file tidak sesuai format gambar yang dipilih.",
        "VALIDATION_ERROR",
        [{ field: "file", message: "File gambar rusak atau format tidak cocok." }],
      );
    }
    if (!isS3Configured()) {
      throw new ServiceUnavailableError(
        "Penyimpanan foto S3 belum dikonfigurasi.",
        "STORAGE_UNAVAILABLE",
      );
    }
    const date = new Date().toISOString().slice(0, 10);
    const filename = `${crypto.randomUUID()}.${detected}`;
    const key = `batches/photos/${date}/${filename}`;
    try {
      await ensureBucketExists();
      await uploadObject(key, bytes, file.type);
    } catch (err) {
      throw new ServiceUnavailableError(describeS3Error(err), "STORAGE_UNAVAILABLE");
    }
    set.status = 201;
    return ok("Foto batch berhasil diunggah.", {
      key,
      url: `/api/batches/photos/${date}/${filename}`,
    });
  })
  .get("/batches/photos/:date/:filename", async ({ request, params }) => {
    await requireRole(request.headers, ["pelelang", "mitra"]);
    if (!PHOTO_DATE_RE.test(params.date) || !PHOTO_NAME_RE.test(params.filename)) {
      throw new ValidationError("Path foto tidak valid.", "VALIDATION_ERROR");
    }
    if (!isS3Configured()) {
      throw new ServiceUnavailableError(
        "Penyimpanan foto S3 belum dikonfigurasi.",
        "STORAGE_UNAVAILABLE",
      );
    }
    const ext = params.filename.split(".").pop()?.toLowerCase() ?? "";
    const contentType = PHOTO_EXT_TO_MIME.get(ext) ?? "application/octet-stream";
    const key = `batches/photos/${params.date}/${params.filename}`;
    try {
      const exists = await objectExists(key);
      if (!exists) {
        throw new NotFoundError("Foto batch tidak ditemukan.", "NOT_FOUND");
      }
      const bytes = await downloadObject(key);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      return new Response(copy, {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "private, max-age=3600",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new ServiceUnavailableError(
        "Penyimpanan foto S3 sedang tidak tersedia.",
        "STORAGE_UNAVAILABLE",
      );
    }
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
