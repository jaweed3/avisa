/** Batas ukuran audio yang diterima endpoint intake audio. */
export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

export const AUDIO_TYPES = new Set([
  "audio/webm",
  "video/webm",
  "audio/ogg",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/aac",
]);

/**
 * WhatsApp mengirim mime dengan parameter (`audio/ogg; codecs=opus`) dan
 * sebagian klien memakai alias x-m4a. Samakan dulu sebelum dicek ke daftar.
 */
export function normalizeAudioMime(raw: string | undefined): string {
  const base = (raw ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (base === "audio/x-m4a" || base === "audio/m4a") return "audio/mp4";
  if (base === "audio/mp3") return "audio/mpeg";
  if (base === "audio/x-wav") return "audio/wav";
  return base;
}
