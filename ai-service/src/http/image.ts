/** Batas ukuran gambar yang diterima endpoint intake gambar (nota timbangan). */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/**
 * Samakan alias mime yang sering dikirim browser/klien (`image/jpg`) sebelum
 * dicek ke daftar, supaya nota berformat standar tidak ditolak sia-sia.
 */
export function normalizeImageMime(raw: string | undefined): string {
  const base = (raw ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (base === "image/jpg" || base === "image/pjpeg") return "image/jpeg";
  if (base === "image/x-png") return "image/png";
  if (base === "image/x-webp") return "image/webp";
  return base;
}
