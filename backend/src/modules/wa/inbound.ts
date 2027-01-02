import { getDb } from "../../db/client";
import { markInboundHandled, markInboundIgnored } from "../../db/repo/inbound";
import type { InboundMessageResult, ReplyParser } from "../offers/inbound";
import { gateInboundMessage, replyToPartner, tryOfferReply } from "../offers/inbound";
import type { InboundMessageInput } from "../offers/inbound";
import {
  cancelPartnerWaitlist,
  holdActivePartnerRequest,
  joinWaitlistFromLatestQuote,
  rejectWaitlistOffer,
} from "../requests/service";
import { replyWithAgent, type WaAgentRunner } from "./agent-channel";
import { resolveWaActor } from "./identity";
import { HELP_COMMANDS, HELP_REPLY } from "./messages";
import { ensureWaOnboarding } from "./onboarding";
import { handlePendingReply } from "./pending";
import { handlePhotoNote, type WaImageReader } from "./photo";
import type { PhoneVerificationPort } from "./verification";
import { handleVoiceNote, type WaTranscriber } from "./voice";

export type { WaAgentRunner } from "./agent-channel";
export type { WaImageReader } from "./photo";
export type { WaTranscriber } from "./voice";

export interface WaInboundDeps {
  replyParser?: ReplyParser;
  /** Untuk test: ganti port verifikasi nomor (default direktori). */
  phoneVerifier?: PhoneVerificationPort;
  /** Untuk test: ganti pemanggilan agent tanpa ai-service. */
  agentRunner?: WaAgentRunner;
  /** Untuk test: ganti transkripsi voice note (default: ai-service /intake/audio). */
  transcribe?: WaTranscriber;
  /** Untuk test: ganti OCR foto nota (default: ai-service /intake/image). */
  readImage?: WaImageReader;
}

/**
 * Satu pintu pesan WhatsApp masuk (dipanggil webhook WAHA / simulator):
 * gerbang dedupe & rate limit -> kenali aktor -> voice note -> command cepat ->
 * balasan konfirmasi -> jalur penawaran deterministik (mitra) -> agent.
 * Tahap berat ada di modul masing-masing: `voice.ts`, `pending-*.ts`, `agent-channel.ts`.
 */
export async function handleWhatsAppMessage(
  input: InboundMessageInput,
  deps: WaInboundDeps = {},
): Promise<InboundMessageResult> {
  const db = getDb();
  const gate = await gateInboundMessage(input);
  if (gate.early) return gate.early;
  const { inboundId, phone } = gate;

  const resolved = await resolveWaActor(
    phone,
    deps.phoneVerifier ? { verifier: deps.phoneVerifier } : {},
  );
  if (!resolved) {
    const reason = `Nomor ${phone} belum terdaftar di Avisa.`;
    await markInboundIgnored(db, inboundId, reason, "ignored");
    return { status: "ignored", inboundId, reason };
  }
  const { actor, partnerScopeId } = resolved;
  const partnerId = actor.partnerId;
  // Kontak pertama nomor terdaftar: perkenalan sekali per nomor+peran,
  // diantrekan sebelum balasan apa pun supaya intro tiba lebih dulu.
  await ensureWaOnboarding(db, {
    phone,
    role: actor.role === "pelelang" ? "pelelang" : "mitra",
    partnerScopeId,
  });
  const base = { inboundId, ...(partnerId ? { partnerId } : {}) };
  let text = input.text.trim();

  // 0) Voice note: transkripsi dulu jadi teks, lalu ikut alur pesan ketik.
  if (input.audio) {
    const voice = await handleVoiceNote({
      audio: input.audio,
      inboundId,
      partnerScopeId,
      partnerId,
      phone,
      ...(deps.transcribe ? { transcribe: deps.transcribe } : {}),
    });
    if (voice.kind === "handled") return voice.result;
    text = voice.text;
  }

  // 0b) Foto nota: OCR dulu jadi teks, lalu ikut alur pesan ketik (khusus pelelang).
  if (input.image) {
    const photo = await handlePhotoNote({
      role: actor.role,
      image: input.image,
      inboundId,
      partnerScopeId,
      partnerId,
      phone,
      ...(deps.readImage ? { readOcr: deps.readImage } : {}),
    });
    if (photo.kind === "handled") return photo.result;
    text = photo.text;
  }

  // 1) Command cepat tanpa LLM.
  if (HELP_COMMANDS.has(text.toLowerCase())) {
    await replyToPartner(db, partnerScopeId, inboundId, HELP_REPLY, phone);
    await markInboundHandled(db, inboundId, { partnerId, action: "help", kind: "command" });
    return { status: "handled", ...base, action: "help" };
  }

  // 2) Antrean tunggu: ANTRI, BATAL ANTRE, TOLAK ANTREAN deterministik.
  if (actor.role === "mitra" && partnerId) {
    const normalized = text
      .toLowerCase()
      .replace(/[!.,]+$/g, "")
      .trim();
    const waitlistAction = /^(antri|antre|nggeh antri|oke antri|ok antri|siap antri)$/.test(
      normalized,
    )
      ? "join"
      : /^(batal antre|batal antri|batalkan antrean|batal antrean)$/.test(normalized)
        ? "cancel"
        : /^(tolak antrean|tolak antrian|tidak jadi antre|gak jadi antre)$/.test(normalized)
          ? "reject"
          : null;
    if (waitlistAction) {
      const result =
        waitlistAction === "join"
          ? await joinWaitlistFromLatestQuote(partnerId)
          : waitlistAction === "cancel"
            ? await cancelPartnerWaitlist(partnerId)
            : await rejectWaitlistOffer(partnerId);
      await replyToPartner(db, partnerScopeId, inboundId, result.message, phone);
      await markInboundHandled(db, inboundId, {
        partnerId,
        action: `waitlist_${waitlistAction}`,
        kind: "request",
      });
      return { status: "handled", ...base, action: `waitlist_${waitlistAction}` };
    }
  }

  // 3) Balasan konfirmasi manusia atas permintaan yang menunggu ("ya"/"batal").
  const pendingReply = await handlePendingReply(actor, text);
  if (pendingReply.handled && pendingReply.reply) {
    const action =
      pendingReply.action === "confirm"
        ? "confirmed"
        : pendingReply.action === "cancel"
          ? "cancelled"
          : "confirm_ask";
    await replyToPartner(db, partnerScopeId, inboundId, pendingReply.reply, phone);
    await markInboundHandled(db, inboundId, { partnerId, action, kind: "confirm" });
    return { status: "handled", ...base, action };
  }

  // 4) Mitra membalas AMBIL atas quote permintaan ikan: tahan stok secara
  // deterministik dan kirim keputusan ke pelelang, tanpa tebakan model.
  if (
    actor.role === "mitra" &&
    partnerId &&
    /^(ambil|tak ambil|saya ambil|nggeh ambil|monggo ambil|oke ambil|ok ambil)[.! ]*$/i.test(text)
  ) {
    const held = await holdActivePartnerRequest(partnerId);
    if (held.status === "hold") {
      // Ack mitra sudah diantrekan domain bersama pesan keputusan pelelang.
      await markInboundHandled(db, inboundId, {
        partnerId,
        action: "request_hold",
        kind: "request",
      });
      return { status: "handled", ...base, action: "request_hold" };
    }
    await replyToPartner(db, partnerScopeId, inboundId, held.message, phone);
    await markInboundHandled(db, inboundId, { partnerId, action: "request_hold", kind: "request" });
    return { status: "handled", ...base, action: "request_hold" };
  }

  // 5) Mitra: balasan penawaran tetap jalur deterministik (cepat + tanpa biaya LLM).
  if (actor.role === "mitra" && partnerId) {
    const handled = await tryOfferReply(
      { inboundId, partnerId, text },
      deps.replyParser ? { replyParser: deps.replyParser } : {},
    );
    if (handled) return handled;
  }

  // 6) Sisanya: agent (scoped ke aktor lewat token aktor).
  return replyWithAgent({
    actor,
    partnerScopeId,
    partnerId,
    phone,
    inboundId,
    text,
    ...(deps.agentRunner ? { runner: deps.agentRunner } : {}),
  });
}
