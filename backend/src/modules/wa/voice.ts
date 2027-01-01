import { getDb } from "../../db/client";
import { markInboundFailed, markInboundIgnored, updateInboundText } from "../../db/repo/inbound";
import { parseIntakeAudio } from "../../infra/ai-client";
import type { Executor } from "../../db/types";
import { MAX_INBOUND_TEXT_CHARS } from "../../shared/limits";
import { replyToPartner, type InboundMessageResult } from "../offers/inbound";
import {
  VOICE_EMPTY_REPLY,
  VOICE_FAILED_PREFIX,
  VOICE_FAILED_SUFFIX,
  VOICE_TOO_LONG_REPLY,
} from "./messages";

export type WaTranscriber = (audio: { base64: string; mimeType: string }) => Promise<string>;

/** Samakan mime WhatsApp (mis. "audio/ogg; codecs=opus", "audio/x-m4a") ke tipe kanonik. */
export function canonicalAudioMime(raw: string): { mime: string; extension: string } {
  const base = raw.split(";")[0]?.trim().toLowerCase() ?? "";
  if (base.includes("ogg") || base.includes("opus")) return { mime: "audio/ogg", extension: "ogg" };
  if (base.includes("mpeg") || base.includes("mp3"))
    return { mime: "audio/mpeg", extension: "mp3" };
  if (base.includes("mp4") || base.includes("m4a") || base.includes("aac"))
    return { mime: "audio/mp4", extension: "m4a" };
  if (base.includes("wav")) return { mime: "audio/wav", extension: "wav" };
  if (base.includes("webm")) return { mime: "audio/webm", extension: "webm" };
  return { mime: "audio/ogg", extension: "ogg" };
}

/** Transkripsi default: kirim voice note ke ai-service `/intake/audio`. */
export const defaultTranscriber: WaTranscriber = async (audio) => {
  const bytes = Buffer.from(audio.base64, "base64");
  const { mime, extension } = canonicalAudioMime(audio.mimeType);
  const file = new File([bytes], `voice.${extension}`, { type: mime });
  const result = await parseIntakeAudio(file);
  return result.text;
};

export interface VoiceStageInput {
  audio: { base64: string; mimeType: string };
  inboundId: string;
  partnerScopeId: string;
  partnerId: string | null;
  /** Nomor pengirim; balasan dikirim ke nomor ini saja. */
  phone?: string;
  transcribe?: WaTranscriber;
}

export type VoiceStageResult =
  { kind: "text"; text: string } | { kind: "handled"; result: InboundMessageResult };

/**
 * Tahap voice note: transkripsi jadi teks lalu ikut alur pesan ketik.
 * Transkrip kosong/terlalu panjang/gagal dibalas jujur dan pesan ditandai.
 */
export async function handleVoiceNote(input: VoiceStageInput): Promise<VoiceStageResult> {
  const db: Executor = getDb();
  const { inboundId, partnerScopeId, partnerId, phone } = input;
  const base = { inboundId, ...(partnerId ? { partnerId } : {}) };
  const reply = (text: string) => replyToPartner(db, partnerScopeId, inboundId, text, phone);
  try {
    const transcript = (await (input.transcribe ?? defaultTranscriber)(input.audio)).trim();
    if (!transcript) {
      await reply(VOICE_EMPTY_REPLY);
      await markInboundIgnored(db, inboundId, "Voice note kosong setelah transkripsi.", "voice");
      return {
        kind: "handled",
        result: { status: "ignored", ...base, reason: "VOICE_EMPTY" },
      };
    }
    if (transcript.length > MAX_INBOUND_TEXT_CHARS) {
      const reason = `Transkrip pesan suara terlalu panjang (maksimal ${MAX_INBOUND_TEXT_CHARS} karakter).`;
      await markInboundIgnored(db, inboundId, reason, "voice");
      await reply(VOICE_TOO_LONG_REPLY);
      return { kind: "handled", result: { status: "ignored", ...base, reason } };
    }
    await updateInboundText(db, inboundId, transcript);
    return { kind: "text", text: transcript };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    await markInboundFailed(db, inboundId, reason, "voice");
    await reply(`${VOICE_FAILED_PREFIX}${reason}${VOICE_FAILED_SUFFIX}`);
    return { kind: "handled", result: { status: "failed", ...base, reason } };
  }
}
