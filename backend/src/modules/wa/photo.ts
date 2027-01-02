import { waImageDailyMax, waImageEnabled } from "../../config/env";
import { getDb } from "../../db/client";
import { markInboundFailed, markInboundIgnored, updateInboundText } from "../../db/repo/inbound";
import type { Executor } from "../../db/types";
import { parseIntakeImage } from "../../infra/ai-client";
import { isRateLimited, recordRateLimitHit, takeDailyQuota } from "../../lib/rate-limit";
import { RATE_LIMITS } from "../../lib/rate-limit-policy";
import { MAX_INBOUND_TEXT_CHARS, MAX_WA_IMAGE_BYTES } from "../../shared/limits";
import { replyToPartner, type InboundMessageResult } from "../offers/inbound";
import {
  PHOTO_DAILY_LIMIT_REPLY,
  PHOTO_DISABLED_REPLY,
  PHOTO_EMPTY_REPLY,
  PHOTO_FAILED_REPLY,
  PHOTO_RATE_LIMITED_REPLY,
  PHOTO_ROLE_REPLY,
  PHOTO_TOO_LONG_REPLY,
  PHOTO_UNSUPPORTED_REPLY,
} from "./messages";

/** Port OCR foto nota: gambar base64 + mime masuk, teks nota keluar. */
export type WaImageReader = (image: { base64: string; mimeType: string }) => Promise<string>;

/** Samakan mime gambar WhatsApp ke tipe kanonik yang diterima ai-service `/intake/image`. */
export function canonicalWaImageMime(raw: string): { mime: string; extension: string } | null {
  const base = raw.split(";")[0]?.trim().toLowerCase() ?? "";
  if (base === "image/jpeg" || base === "image/jpg" || base === "image/pjpeg") {
    return { mime: "image/jpeg", extension: "jpg" };
  }
  if (base === "image/png") return { mime: "image/png", extension: "png" };
  if (base === "image/webp") return { mime: "image/webp", extension: "webp" };
  return null;
}

/** OCR default: kirim foto nota ke ai-service `/intake/image` (GLM-OCR). */
export const defaultImageReader: WaImageReader = async (image) => {
  const bytes = Buffer.from(image.base64, "base64");
  if (bytes.byteLength > MAX_WA_IMAGE_BYTES) {
    throw new Error("Ukuran gambar melebihi batas maksimum.");
  }
  const canon = canonicalWaImageMime(image.mimeType);
  if (!canon) throw new Error(`Format gambar ${image.mimeType} tidak didukung.`);
  const file = new File([bytes], `nota.${canon.extension}`, { type: canon.mime });
  const result = await parseIntakeImage(file);
  return result.text;
};

export interface PhotoStageInput {
  /** Peran aktor pemilik nomor; foto nota hanya untuk pelelang. */
  role: string;
  image: { base64: string; mimeType: string };
  inboundId: string;
  partnerScopeId: string;
  partnerId: string | null;
  /** Nomor pengirim; dipakai balasan dan kunci rate limit per nomor. */
  phone?: string;
  readOcr?: WaImageReader;
}

export type PhotoStageResult =
  { kind: "text"; text: string } | { kind: "handled"; result: InboundMessageResult };

/**
 * Tahap foto nota: OCR gambar jadi teks lalu ikut alur pesan ketik (seperti voice note).
 * Guardrail: hanya peran pelelang, mime jpeg/png/webp, ukuran dibatasi saat unduh,
 * batas per menit (RATE_LIMITS.waImage) + kuota harian per nomor, teks hasil
 * dibatasi panjangnya, dan kegagalan/kosong dibalas jujur tanpa membocorkan detail internal.
 */
export async function handlePhotoNote(input: PhotoStageInput): Promise<PhotoStageResult> {
  const db: Executor = getDb();
  const { inboundId, partnerScopeId, partnerId, phone } = input;
  const base = { inboundId, ...(partnerId ? { partnerId } : {}) };
  const reply = (text: string) => replyToPartner(db, partnerScopeId, inboundId, text, phone);
  const ignore = async (reason: string, text: string): Promise<PhotoStageResult> => {
    await reply(text);
    await markInboundIgnored(db, inboundId, reason, "photo");
    return { kind: "handled", result: { status: "ignored", ...base, reason } };
  };

  if (!waImageEnabled()) {
    return ignore("Foto nota dimatikan (WA_IMAGE_ENABLED=0).", PHOTO_DISABLED_REPLY);
  }
  if (input.role !== "pelelang") {
    return ignore("Foto nota dari peran non-pelelang ditolak.", PHOTO_ROLE_REPLY);
  }
  if (!canonicalWaImageMime(input.image.mimeType)) {
    return ignore(
      `Format gambar tidak didukung: ${input.image.mimeType}.`,
      PHOTO_UNSUPPORTED_REPLY,
    );
  }

  // Batas biaya: OCR (GPU) + parsing LLM dihitung per nomor, terpisah dari
  // batas pesan masuk biasa supaya spam foto tidak menghabiskan kuota.
  const limitKey = `wa-image:${phone ?? inboundId}`;
  if (isRateLimited(limitKey, RATE_LIMITS.waImage.limit, RATE_LIMITS.waImage.windowMs)) {
    return ignore("Foto nota dikirim terlalu sering (rate limit).", PHOTO_RATE_LIMITED_REPLY);
  }
  recordRateLimitHit(limitKey);
  const dailyMax = waImageDailyMax();
  const daily = takeDailyQuota(`wa-image-daily:${phone ?? inboundId}`, dailyMax);
  if (!daily.allowed) {
    return ignore(`Batas harian foto nota tercapai (${dailyMax}/hari).`, PHOTO_DAILY_LIMIT_REPLY);
  }

  try {
    const text = (await (input.readOcr ?? defaultImageReader)(input.image)).trim();
    if (!text) return ignore("Foto nota kosong setelah OCR.", PHOTO_EMPTY_REPLY);
    if (text.length > MAX_INBOUND_TEXT_CHARS) {
      return ignore(
        `Teks nota terlalu panjang (maksimal ${MAX_INBOUND_TEXT_CHARS} karakter).`,
        PHOTO_TOO_LONG_REPLY,
      );
    }
    await updateInboundText(db, inboundId, text);
    return { kind: "text", text };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`[wa] foto nota gagal diproses (${inboundId}):`, reason);
    await reply(PHOTO_FAILED_REPLY);
    await markInboundFailed(db, inboundId, reason, "photo");
    return { kind: "handled", result: { status: "failed", ...base, reason } };
  }
}
