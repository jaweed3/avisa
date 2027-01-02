import { MAX_AUDIO_BYTES } from "../../../shared/limits";
import { wahaBaseUrl, wahaHeaders } from "./config";

const MEDIA_TIMEOUT_MS = 15_000;

/**
 * Normalisasi URL media WAHA ke origin `WAHA_BASE_URL` dan kunci hanya path `/api/files/`.
 * Mencegah SSRF ke host lain sekaligus menangani hostname `localhost` yang dikirim WAHA
 * di belakang jaringan Docker internal.
 */
export function resolveSafeWahaMediaUrl(rawUrl: string): string {
  const base = new URL(wahaBaseUrl());
  const parsed = new URL(rawUrl, base);
  if (!parsed.pathname.startsWith("/api/files/")) {
    throw new Error("URL media WAHA tidak sah (hanya path /api/files/ yang diizinkan).");
  }
  return `${base.origin}${parsed.pathname}${parsed.search}`;
}

export interface WahaMediaOptions {
  /** Batas ukuran unduhan (byte); default MAX_AUDIO_BYTES. */
  maxBytes?: number;
  /** Label untuk pesan galat: "audio" (default) atau "gambar". */
  label?: string;
}

export async function downloadWahaMedia(
  rawUrl: string,
  fallbackMime: string,
  fetchImpl: typeof fetch = fetch,
  opts: WahaMediaOptions = {},
): Promise<{ base64: string; mimeType: string }> {
  const maxBytes = opts.maxBytes ?? MAX_AUDIO_BYTES;
  const label = opts.label ?? "audio";
  const safeUrl = resolveSafeWahaMediaUrl(rawUrl);
  const res = await fetchImpl(safeUrl, {
    headers: wahaHeaders(),
    signal: AbortSignal.timeout(MEDIA_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Gagal mengunduh media WAHA (HTTP ${res.status}).`);
  }
  const contentLength = Number(res.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new Error(`Ukuran ${label} WAHA melebihi batas maksimum.`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength === 0) {
    throw new Error(`File ${label} WAHA kosong.`);
  }
  if (bytes.byteLength > maxBytes) {
    throw new Error(`Ukuran ${label} WAHA melebihi batas maksimum.`);
  }
  const mimeType = res.headers.get("content-type")?.split(";")[0]?.trim() || fallbackMime;
  return {
    base64: Buffer.from(bytes).toString("base64"),
    mimeType,
  };
}
