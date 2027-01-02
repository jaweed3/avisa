import { Elysia } from "elysia";
import { checkInternalKey } from "../http/internal-key";
import { AUDIO_TYPES, MAX_AUDIO_BYTES, normalizeAudioMime } from "../http/audio";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, normalizeImageMime } from "../http/image";
import { parseIntake } from "../intake/service";
import { ok } from "../lib/response";
import { createOcr } from "../llm/ocr";
import { createStt } from "../llm/stt";
import { UpstreamError, ValidationError } from "../shared/errors";
import { intakeRequestSchema } from "../shared/schemas";

export const intakeRoutes = new Elysia()
  .post("/intake/parse", async ({ request, body }) => {
    checkInternalKey(request.headers);
    const parsed = await parseIntake(intakeRequestSchema.parse(body).text);
    const message =
      parsed.batches.length === 0
        ? "Tidak ada batch yang dapat diekstrak."
        : parsed.source === "fallback"
          ? "Ekstraksi batch berhasil lewat fallback deterministik."
          : "Ekstraksi batch berhasil.";
    return ok(message, {
      batches: parsed.batches,
      warnings: parsed.warnings,
      source: parsed.source,
    });
  })
  .post("/intake/audio", async ({ request, body }) => {
    checkInternalKey(request.headers);
    const file = (body as { file?: File } | null)?.file;
    if (!file) {
      throw new ValidationError("Field file audio wajib ada.", "AUDIO_FILE_REQUIRED");
    }
    if (file.size > MAX_AUDIO_BYTES) {
      throw new ValidationError("Ukuran audio melebihi batas 10 MB.", "AUDIO_INVALID", [
        { field: "file", message: "Ukuran audio maksimal 10 MB." },
      ]);
    }
    const normalizedType = normalizeAudioMime(file.type);
    if (normalizedType && !AUDIO_TYPES.has(normalizedType)) {
      throw new ValidationError(
        `Tipe audio ${file.type} tidak didukung (gunakan webm/ogg/mpeg/wav/mp4).`,
        "AUDIO_INVALID",
        [{ field: "file", message: "Format audio tidak didukung." }],
      );
    }
    let text: string;
    try {
      text = await createStt().transcribe(file, file.name || "audio.webm");
    } catch (error) {
      console.error(
        "[ai-service] transkripsi gagal:",
        error instanceof Error ? error.message : String(error),
      );
      throw new UpstreamError(
        "Transkripsi audio gagal diproses oleh provider STT.",
        "STT_UPSTREAM_ERROR",
      );
    }
    const parsed = await parseIntake(text);
    return ok("Audio berhasil ditranskripsi dan diekstrak.", {
      text,
      batches: parsed.batches,
      warnings: parsed.warnings,
      source: parsed.source,
    });
  })
  .post("/intake/image", async ({ request, body }) => {
    checkInternalKey(request.headers);
    const file = (body as { file?: File } | null)?.file;
    if (!file) {
      throw new ValidationError("Field file gambar wajib ada.", "IMAGE_FILE_REQUIRED");
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new ValidationError("Ukuran gambar melebihi batas 10 MB.", "IMAGE_INVALID", [
        { field: "file", message: "Ukuran gambar maksimal 10 MB." },
      ]);
    }
    const normalizedType = normalizeImageMime(file.type);
    if (normalizedType && !IMAGE_TYPES.has(normalizedType)) {
      throw new ValidationError(
        `Tipe gambar ${file.type} tidak didukung (gunakan jpeg/png/webp).`,
        "IMAGE_INVALID",
        [{ field: "file", message: "Format gambar tidak didukung." }],
      );
    }
    let text: string;
    try {
      text = await createOcr().extractText(file, file.name || "nota.jpg");
    } catch (error) {
      console.error(
        "[ai-service] OCR gagal:",
        error instanceof Error ? error.message : String(error),
      );
      throw new UpstreamError(
        "Ekstraksi teks gambar gagal diproses oleh provider OCR.",
        "OCR_UPSTREAM_ERROR",
      );
    }
    const parsed = await parseIntake(text);
    return ok("Gambar berhasil diekstrak.", {
      text,
      batches: parsed.batches,
      warnings: parsed.warnings,
      source: parsed.source,
    });
  });
