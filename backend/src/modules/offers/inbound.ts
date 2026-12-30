import { getDb } from "../../db/client";
import type { OfferRecord } from "../../db/repo/mappers";
import {
  insertInboundMessage,
  markInboundFailed,
  markInboundHandled,
  markInboundIgnored,
} from "../../db/repo/inbound";
import { findOffers } from "../../db/repo/offers";
import { findPartnerIdByPhone } from "../../db/repo/partners";
import type { Executor } from "../../db/types";
import { parsePartnerReply, type ParsedPartnerReply } from "../../infra/ai-client";
import { enqueueNotification } from "../notifications/service";
import { normalizePhone } from "../../infra/whatsapp/phone";
import { isRateLimited, recordRateLimitHit } from "../../lib/rate-limit";
import { RATE_LIMITS } from "../../lib/rate-limit-policy";
import { AppError } from "../../shared/errors";
import type { RespondInput } from "../../shared/schemas";
import { extractOfferCode, offerCode } from "./code";
import { HELP_TEXT } from "./messages";
import { offerOutcomeMessage } from "./outcome";
import { respondOffer } from "./service";

export interface InboundMessageInput {
  waMessageId: string;
  fromPhone: string;
  text: string;
}

export interface InboundMessageResult {
  status: "handled" | "ignored" | "duplicate" | "failed";
  inboundId: string;
  partnerId?: string;
  offerId?: string;
  action?: string;
  reason?: string;
}

async function replyToPartner(
  exec: Executor,
  partnerId: string,
  inboundId: string,
  text: string,
): Promise<void> {
  await enqueueNotification(exec, { partnerId, text, dedupeKey: `reply:${inboundId}` });
}

function pickOffer(active: OfferRecord[], text: string): OfferRecord | null {
  const code = extractOfferCode(text);
  if (code) return active.find((offer) => offerCode(offer.id) === code) ?? null;
  return active.length === 1 ? (active[0] ?? null) : null;
}

export type ReplyParser = (
  text: string,
  referencePricePerKg?: number,
) => Promise<ParsedPartnerReply | null>;

/**
 * Proses satu pesan masuk dari mitra lewat WhatsApp.
 *
 * Idempoten lewat waMessageId. Nomor pengirim harus terdaftar di partners.phone.
 * Approval pelelang TIDAK PERNAH diisi dari jalur ini: klaim mitra bukan izin.
 */
export async function handleInboundMessage(
  input: InboundMessageInput,
  deps: { replyParser?: ReplyParser } = {},
): Promise<InboundMessageResult> {
  const db = getDb();
  const fromPhone = normalizePhone(input.fromPhone);
  const { inserted, id } = await insertInboundMessage(db, {
    waMessageId: input.waMessageId,
    fromPhone,
    text: input.text,
  });
  if (!inserted) return { status: "duplicate", inboundId: id };

  if (input.text.length > 2000) {
    const reason = "Pesan terlalu panjang (maksimal 2000 karakter).";
    await markInboundIgnored(db, id, reason);
    return { status: "ignored", inboundId: id, reason };
  }
  const inboundKey = `inbound:${fromPhone}`;
  if (
    isRateLimited(inboundKey, RATE_LIMITS.inboundMessage.limit, RATE_LIMITS.inboundMessage.windowMs)
  ) {
    const reason = "Terlalu banyak pesan masuk dalam waktu singkat.";
    await markInboundIgnored(db, id, reason);
    return { status: "ignored", inboundId: id, reason };
  }
  recordRateLimitHit(inboundKey);

  const partnerId = await findPartnerIdByPhone(db, fromPhone);
  if (!partnerId) {
    const reason = `Nomor ${fromPhone} belum terdaftar sebagai mitra.`;
    await markInboundIgnored(db, id, reason);
    return { status: "ignored", inboundId: id, reason };
  }

  const active = (await findOffers(db, { partnerId }))
    .filter((offer) => offer.status === "sent" || offer.status === "negotiating")
    .sort((a, b) => a.deadlineAt.getTime() - b.deadlineAt.getTime());
  if (active.length === 0) {
    const reason = "Tidak ada penawaran aktif untuk mitra ini.";
    await markInboundIgnored(db, id, reason);
    return { status: "ignored", inboundId: id, partnerId, reason };
  }

  const offer = pickOffer(active, input.text);
  if (!offer) {
    const reason = `Ada ${active.length} penawaran aktif; sebutkan kode penawaran (#xxxxxx).`;
    await markInboundIgnored(db, id, reason);
    await replyToPartner(
      db,
      partnerId,
      id,
      `Halo, saat ini ada ${active.length} penawaran aktif untuk Bapak/Ibu. ` +
        `Supaya tidak tertukar, sebutkan kode penawarannya ya, misalnya #${offerCode(active[0]?.id ?? "")}. ${HELP_TEXT}`,
    );
    return { status: "ignored", inboundId: id, partnerId, reason };
  }

  try {
    const parser = deps.replyParser ?? parsePartnerReply;
    const parsed: ParsedPartnerReply | null = await parser(input.text, offer.pricePerKg);
    if (!parsed) {
      const reason = "Balasan tidak dikenali.";
      await markInboundIgnored(db, id, reason);
      await replyToPartner(
        db,
        partnerId,
        id,
        `Maaf, maksud balasannya belum kami tangkap. ${HELP_TEXT} Kode penawarannya #${offerCode(offer.id)}.`,
      );
      return { status: "ignored", inboundId: id, partnerId, offerId: offer.id, reason };
    }

    const respondInput: RespondInput = {
      action: parsed.action,
      pricePerKg: parsed.pricePerKg,
      kg: parsed.kg,
    };
    const outcome = await respondOffer(offer.id, respondInput, partnerId);
    await markInboundHandled(db, id, {
      partnerId,
      offerId: offer.id,
      action: parsed.action,
    });
    // Deal terkunci sudah mengirim konfirmasi di transaksi acceptOffer.
    // Balasan inbound hanya untuk hasil yang belum punya notifikasi mitra,
    // supaya konfirmasi yang sama tidak terkirim dua kali.
    if (outcome.status !== "accepted") {
      await replyToPartner(
        db,
        partnerId,
        id,
        `${offerOutcomeMessage(outcome)} (Kode penawaran #${offerCode(offer.id)})`,
      );
    }
    return {
      status: "handled",
      inboundId: id,
      partnerId,
      offerId: offer.id,
      action: parsed.action,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    await markInboundFailed(db, id, reason);
    if (error instanceof AppError) {
      // Domain menolak (mis. sudah ada deal, atau nego butuh approval): beri tahu mitra, jangan diam.
      await replyToPartner(
        db,
        partnerId,
        id,
        `Maaf, penawaran #${offerCode(offer.id)} belum bisa kami proses: ${reason}`,
      );
    }
    return { status: "failed", inboundId: id, partnerId, offerId: offer.id, reason };
  }
}
