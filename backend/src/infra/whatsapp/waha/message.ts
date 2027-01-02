import { wahaBaseUrl, wahaHeaders, wahaSession } from "./config";

/**
 * Parser payload webhook WAHA (engine GOWS) tanpa ketergantungan Baileys:
 * normalisasi JID -> nomor telepon, resolusi `@lid` lewat SenderAlt atau Lids API,
 * dan ekstraksi teks / metadata audio.
 */

export interface WahaMediaMeta {
  url: string;
  mimeType: string;
}

export interface ParsedWahaMessage {
  kind: "message";
  waMessageId: string;
  fromPhone: string;
  text: string;
  media?: WahaMediaMeta;
}

export interface IgnoredWahaMessage {
  kind: "ignored";
  reason: string;
}

export type WahaParseResult = ParsedWahaMessage | IgnoredWahaMessage;

export interface WahaWebhookEnvelope {
  event?: unknown;
  session?: unknown;
  payload?: {
    id?: unknown;
    from?: unknown;
    fromMe?: unknown;
    body?: unknown;
    hasMedia?: unknown;
    media?: {
      url?: unknown;
      mimetype?: unknown;
    } | null;
    _data?: {
      Info?: {
        SenderAlt?: unknown;
      } | null;
    } | null;
  } | null;
}

const lidCache = new Map<string, string>();

/** Mime gambar yang boleh ikut diproses jadi media (foto nota timbangan). */
const IMAGE_MIME_ALLOW = /^image\/(jpeg|jpg|png|webp)$/i;

/** Audio atau gambar yang didukung untuk diproses (bukan sticker/video/dokumen). */
function isSupportedMediaMime(mimeType: string): boolean {
  return mimeType.startsWith("audio/") || IMAGE_MIME_ALLOW.test(mimeType);
}

/**
 * Nomor telepon dari JID WhatsApp: `6281234567890:12@s.whatsapp.net` atau `6281234567890@c.us`
 * -> `6281234567890`. JID non-nomor (`@g.us`, `@lid`, broadcast, newsletter) ditolak.
 */
export function phoneFromJid(jid: string): string | null {
  if (!jid) return null;
  const [userPart, domain] = jid.split("@");
  if (!userPart || !domain) return null;
  if (domain !== "s.whatsapp.net" && domain !== "c.us") return null;
  const digits = (userPart.split(":")[0] ?? "").replace(/\D/g, "");
  return digits.length > 0 ? digits : null;
}

async function resolveLidViaApi(lid: string, fetchImpl: typeof fetch): Promise<string | null> {
  const cached = lidCache.get(lid);
  if (cached) return cached;

  const url =
    `${wahaBaseUrl()}/api/${encodeURIComponent(wahaSession())}` +
    `/lids/${encodeURIComponent(lid)}`;
  const res = await fetchImpl(url, {
    headers: wahaHeaders(),
    signal: AbortSignal.timeout(5_000),
  }).catch(() => null);
  if (!res || !res.ok) return null;

  const data = (await res.json().catch(() => null)) as {
    pn?: unknown;
    phoneNumber?: unknown;
  } | null;
  const raw =
    typeof data?.pn === "string"
      ? data.pn
      : typeof data?.phoneNumber === "string"
        ? data.phoneNumber
        : "";
  const phone = phoneFromJid(raw) ?? (raw.replace(/\D/g, "") || null);
  if (phone) lidCache.set(lid, phone);
  return phone;
}

/** Bersihkan cache LID in-memory (dipakai test). */
export function clearLidCache(): void {
  lidCache.clear();
}

export async function parseWahaWebhookPayload(
  raw: unknown,
  deps: { fetchFn?: typeof fetch } = {},
): Promise<WahaParseResult> {
  if (typeof raw !== "object" || raw === null) {
    return { kind: "ignored", reason: "Payload webhook bukan objek JSON." };
  }
  const envelope = raw as WahaWebhookEnvelope;
  if (envelope.event !== "message") {
    return { kind: "ignored", reason: `Event ${String(envelope.event ?? "unknown")} dilewati.` };
  }
  const payload = envelope.payload;
  if (!payload || typeof payload !== "object") {
    return { kind: "ignored", reason: "Field payload kosong." };
  }
  if (payload.fromMe === true) {
    return { kind: "ignored", reason: "Pesan keluar sendiri (fromMe)." };
  }
  const from = typeof payload.from === "string" ? payload.from.trim() : "";
  if (
    !from ||
    from.endsWith("@g.us") ||
    from.endsWith("@newsletter") ||
    from === "status@broadcast"
  ) {
    return { kind: "ignored", reason: "Pengirim bukan chat pribadi." };
  }

  let fromPhone = phoneFromJid(from);
  if (!fromPhone && from.endsWith("@lid")) {
    const senderAlt =
      typeof payload._data?.Info?.SenderAlt === "string" ? payload._data.Info.SenderAlt : "";
    fromPhone = phoneFromJid(senderAlt);
    if (!fromPhone) {
      fromPhone = await resolveLidViaApi(from, deps.fetchFn ?? fetch);
    }
    if (fromPhone) lidCache.set(from, fromPhone);
  }
  if (!fromPhone) {
    return { kind: "ignored", reason: "Nomor pengirim tidak dapat dipetakan." };
  }

  const waMessageId = typeof payload.id === "string" ? payload.id.trim() : "";
  if (!waMessageId) {
    return { kind: "ignored", reason: "ID pesan kosong." };
  }

  const text = typeof payload.body === "string" ? payload.body : "";
  let media: WahaMediaMeta | undefined;
  if (payload.hasMedia === true && payload.media && typeof payload.media === "object") {
    const mediaUrl = typeof payload.media.url === "string" ? payload.media.url.trim() : "";
    const mimeType =
      typeof payload.media.mimetype === "string" && payload.media.mimetype.trim()
        ? payload.media.mimetype.trim()
        : "";
    if (mediaUrl && isSupportedMediaMime(mimeType)) {
      media = { url: mediaUrl, mimeType };
    }
  }

  if (!text.trim() && !media) {
    return { kind: "ignored", reason: "Pesan tanpa teks maupun media yang didukung." };
  }

  return {
    kind: "message",
    waMessageId,
    fromPhone,
    text,
    ...(media ? { media } : {}),
  };
}
