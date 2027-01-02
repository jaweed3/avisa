import { getDb } from "../../db/client";
import type { OfferRecord } from "../../db/repo/mappers";
import {
  insertInboundMessage,
  markInboundFailed,
  markInboundHandled,
  markInboundIgnored,
} from "../../db/repo/inbound";
import { findBatch } from "../../db/repo/batches";
import { findOffers } from "../../db/repo/offers";
import { findPartnerPhone } from "../../db/repo/partners";
import { isPelelangPhoneDb } from "../wa/pelelang-phones";
import type { Executor } from "../../db/types";
import { parsePartnerReply, type ParsedPartnerReply } from "../../infra/ai-client";
import { enqueueNotification } from "../notifications/service";
import { normalizePhone } from "../../infra/whatsapp/phone";
import { isRateLimited, recordRateLimitHit } from "../../lib/rate-limit";
import { RATE_LIMITS } from "../../lib/rate-limit-policy";
import { AppError } from "../../shared/errors";
import { MAX_INBOUND_TEXT_CHARS } from "../../shared/limits";
import type { RespondInput } from "../../shared/schemas";
import { extractOfferCode, offerCode } from "./code";
import { HELP_TEXT } from "./messages";
import { humanOfferErrorMessage, offerOutcomeMessage, PRICE_CLARIFY_MESSAGE } from "./outcome";
import { respondOffer } from "./service";

export interface InboundMessageInput {
  waMessageId: string;
  fromPhone: string;
  text: string;
  /** Pesan suara WhatsApp (base64 + mime); ditranskripsi jadi teks sebelum diproses. */
  audio?: { base64: string; mimeType: string };
  /** Foto nota WhatsApp (base64 + mime); di-OCR jadi teks sebelum diproses. */
  image?: { base64: string; mimeType: string };
}

export interface InboundMessageResult {
  status: "handled" | "ignored" | "duplicate" | "failed";
  inboundId: string;
  partnerId?: string;
  offerId?: string;
  action?: string;
  reason?: string;
  /** Terisi kalau balasan datang dari agent, bukan dari jalur deterministik. */
  agent?: { runId?: string; source?: string };
}

/** Balasan ke nomor pengirim; lewat outbox supaya jeda kirim & retry ikut terjaga. */
export async function replyToPartner(
  exec: Executor,
  partnerId: string,
  inboundId: string,
  text: string,
  targetPhone?: string | null,
): Promise<void> {
  await enqueueNotification(exec, {
    partnerId,
    text,
    dedupeKey: `reply:${inboundId}`,
    ...(targetPhone ? { targetPhone } : {}),
  });
}

export function pickOffer(active: OfferRecord[], text: string): OfferRecord | null {
  const code = extractOfferCode(text);
  if (code) return active.find((offer) => offerCode(offer.id) === code) ?? null;
  return active.length === 1 ? (active[0] ?? null) : null;
}

export type ReplyParser = (
  text: string,
  referencePricePerKg?: number,
) => Promise<ParsedPartnerReply | null>;

/** Ambil penawaran aktif mitra (urut deadline terdekat) — dipakai jalur offer & router WA. */
export async function findActiveOffers(partnerId: string): Promise<OfferRecord[]> {
  return (await findOffers(getDb(), { partnerId }))
    .filter((offer) => offer.status === "sent" || offer.status === "negotiating")
    .sort((a, b) => a.deadlineAt.getTime() - b.deadlineAt.getTime());
}

export type InboundGateOutcome =
  | {
      /** Terisi kalau pesan berhenti di gerbang (duplikat, terlalu panjang, kena rate limit). */
      early: InboundMessageResult;
      inboundId?: undefined;
      phone?: undefined;
    }
  | { early?: undefined; inboundId: string; phone: string };

/**
 * Gerbang semua pesan masuk WhatsApp: idempoten per wa_message_id, batas panjang,
 * dan rate limit per nomor. Dipakai jalur penawaran maupun kanal agent.
 */
export async function gateInboundMessage(input: InboundMessageInput): Promise<InboundGateOutcome> {
  const db = getDb();
  const phone = normalizePhone(input.fromPhone);
  const { inserted, id } = await insertInboundMessage(db, {
    waMessageId: input.waMessageId,
    fromPhone: phone,
    text: input.text,
  });
  if (!inserted) return { early: { status: "duplicate", inboundId: id } };

  if (input.text.length > MAX_INBOUND_TEXT_CHARS) {
    const reason = `Pesan terlalu panjang (maksimal ${MAX_INBOUND_TEXT_CHARS} karakter).`;
    await markInboundIgnored(db, id, reason, "ignored");
    return { early: { status: "ignored", inboundId: id, reason } };
  }
  const inboundKey = `inbound:${phone}`;
  if (
    isRateLimited(inboundKey, RATE_LIMITS.inboundMessage.limit, RATE_LIMITS.inboundMessage.windowMs)
  ) {
    const reason = "Terlalu banyak pesan masuk dalam waktu singkat.";
    await markInboundIgnored(db, id, reason, "ignored");
    return { early: { status: "ignored", inboundId: id, reason } };
  }
  recordRateLimitHit(inboundKey);
  return { inboundId: id, phone };
}

/**
 * Jalur deterministik balasan penawaran mitra (tanpa LLM).
 * Mengembalikan null kalau pesan bukan balasan penawaran yang bisa diproses —
 * pemanggil (router WA) boleh melanjutkannya ke agent.
 */
export async function tryOfferReply(
  contact: { inboundId: string; partnerId: string; text: string },
  deps: { replyParser?: ReplyParser } = {},
): Promise<InboundMessageResult | null> {
  const db = getDb();
  const { inboundId, partnerId, text } = contact;
  const active = await findActiveOffers(partnerId);
  if (active.length === 0) return null;

  const offer = pickOffer(active, text);
  if (!offer) {
    // Pesan yang bukan balasan penawaran diteruskan ke agent, bukan ditahan
    // daftar kode. Hanya balasan deal yang ambigu yang diminta kodenya.
    const parser = deps.replyParser ?? parsePartnerReply;
    const parsed = await parser(text, active[0]?.pricePerKg);
    if (!parsed) return null;
    const reason = `Ada ${active.length} penawaran aktif; sebutkan kode penawaran (#xxxxxx).`;
    await markInboundIgnored(db, inboundId, reason, "offer_reply");
    const lines: string[] = [];
    for (const o of active) {
      const batch = await findBatch(db, o.batchId);
      const fish = batch ? `${batch.species} grade ${batch.grade} ` : "";
      lines.push(
        `• #${offerCode(o.id)} ${fish}${o.kg} kg di Rp${o.pricePerKg.toLocaleString("id-ID")}/kg`,
      );
    }
    const list = lines.join("\n");
    await replyToPartner(
      db,
      partnerId,
      inboundId,
      `Halo Pak/Bu, saat ini ada ${active.length} penawaran aktif:\n\n${list}\n\n` +
        `Supaya tidak tertukar, sebutkan kodenya ya waktu membalas. ${HELP_TEXT}`,
    );
    return { status: "ignored", inboundId, partnerId, reason };
  }

  try {
    const parser = deps.replyParser ?? parsePartnerReply;
    const parsed: ParsedPartnerReply | null = await parser(text, offer.pricePerKg);
    if (!parsed) return null;
    if (parsed.clarify) {
      await markInboundHandled(db, inboundId, {
        partnerId,
        offerId: offer.id,
        action: "clarify",
      });
      await replyToPartner(db, partnerId, inboundId, PRICE_CLARIFY_MESSAGE);
      return { status: "handled", inboundId, partnerId, offerId: offer.id, action: "clarify" };
    }

    const respondInput: RespondInput = {
      action: parsed.action,
      pricePerKg: parsed.pricePerKg,
      kg: parsed.kg,
    };
    const outcome = await respondOffer(offer.id, respondInput, partnerId);
    await markInboundHandled(db, inboundId, {
      partnerId,
      offerId: offer.id,
      action: parsed.action,
    });
    // Deal terkunci sudah mengirim konfirmasi di transaksi acceptOffer.
    // Balasan inbound hanya untuk hasil yang belum punya notifikasi mitra,
    // supaya konfirmasi yang sama tidak terkirim dua kali.
    if (outcome.status !== "accepted") {
      // Permintaan keputusan nego hanya ke pelelang. Bila nomor mitra sama
      // dengan nomor pelelang, ack mitra tidak dikirim lagi supaya satu HP
      // tidak menerima dua pesan untuk keputusan yang sama; pesan pelelang
      // sudah memuat usulan harga dan status belum disetujui.
      const partnerPhone = await findPartnerPhone(db, partnerId);
      const sameAsPelelang =
        outcome.status === "negotiating" &&
        partnerPhone !== null &&
        (await isPelelangPhoneDb(db, partnerPhone));
      if (!sameAsPelelang) {
        await replyToPartner(db, partnerId, inboundId, offerOutcomeMessage(outcome));
      }
    }
    return {
      status: "handled",
      inboundId,
      partnerId,
      offerId: offer.id,
      action: parsed.action,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    await markInboundFailed(db, inboundId, reason);
    if (error instanceof AppError) {
      // Domain menolak (mis. sudah ada deal, atau nego butuh approval): beri tahu mitra, jangan diam.
      await replyToPartner(db, partnerId, inboundId, humanOfferErrorMessage(error));
    }
    return { status: "failed", inboundId, partnerId, offerId: offer.id, reason };
  }
}
