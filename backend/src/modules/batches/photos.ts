import {
  describeS3Error,
  downloadObject,
  ensureBucketExists,
  isS3Configured,
  objectExists,
  uploadObject,
} from "../../infra/s3";
import { NotFoundError, ServiceUnavailableError, ValidationError } from "../../shared/errors";

/** Foto batch: batas ukuran, format yang didukung, dan validasi tanda tangan file. */
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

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

export type PhotoExt = "jpg" | "png" | "webp";

/** Deteksi format gambar dari magic bytes (bukan dari nama/mime yang bisa dipalsukan). */
export function detectImageExt(bytes: Uint8Array): PhotoExt | null {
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

export interface StoredPhoto {
  key: string;
  date: string;
  filename: string;
  url: string;
}

/** Validasi file foto (ukuran, mime, magic bytes) lalu simpan ke object storage. */
export async function storeBatchPhoto(
  file: File | undefined,
  now: Date = new Date(),
): Promise<StoredPhoto> {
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
  const date = now.toISOString().slice(0, 10);
  const filename = `${crypto.randomUUID()}.${detected}`;
  const key = `batches/photos/${date}/${filename}`;
  try {
    await ensureBucketExists();
    await uploadObject(key, bytes, file.type);
  } catch (err) {
    throw new ServiceUnavailableError(describeS3Error(err), "STORAGE_UNAVAILABLE");
  }
  return { key, date, filename, url: `/api/batches/photos/${date}/${filename}` };
}

export interface LoadedPhoto {
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
}

/** Ambil foto batch dari object storage berdasarkan tanggal & nama file tervalidasi. */
export async function loadBatchPhoto(date: string, filename: string): Promise<LoadedPhoto> {
  if (!PHOTO_DATE_RE.test(date) || !PHOTO_NAME_RE.test(filename)) {
    throw new ValidationError("Path foto tidak valid.", "VALIDATION_ERROR");
  }
  if (!isS3Configured()) {
    throw new ServiceUnavailableError(
      "Penyimpanan foto S3 belum dikonfigurasi.",
      "STORAGE_UNAVAILABLE",
    );
  }
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const contentType = PHOTO_EXT_TO_MIME.get(ext) ?? "application/octet-stream";
  const key = `batches/photos/${date}/${filename}`;
  try {
    const exists = await objectExists(key);
    if (!exists) {
      throw new NotFoundError("Foto batch tidak ditemukan.", "NOT_FOUND");
    }
    const bytes = await downloadObject(key);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return { bytes: copy, contentType };
  } catch (err) {
    if (err instanceof NotFoundError) throw err;
    throw new ServiceUnavailableError(
      "Penyimpanan foto S3 sedang tidak tersedia.",
      "STORAGE_UNAVAILABLE",
    );
  }
}
