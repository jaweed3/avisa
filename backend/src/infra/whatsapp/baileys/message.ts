/**
 * Parser pesan WhatsApp (Baileys) tanpa koneksi jaringan: JID -> nomor, teks,
 * dan mime voice note. Dipisah dari socket supaya mudah diuji dan dipakai ulang.
 */

/**
 * Nomor telepon dari JID WhatsApp: `6281234567890:12@s.whatsapp.net` -> `6281234567890`.
 * JID non-nomor (grup `@g.us`, `@lid`, broadcast) ditolak supaya tidak salah petakan mitra.
 */
export function phoneFromJid(jid: string): string | null {
  if (!jid) return null;
  const [userPart, domain] = jid.split("@");
  if (!userPart || !domain) return null;
  if (domain !== "s.whatsapp.net" && domain !== "c.us") return null;
  const digits = (userPart.split(":")[0] ?? "").replace(/\D/g, "");
  return digits.length > 0 ? digits : null;
}

/** Teks dari pesan WhatsApp: teks biasa atau balasan ber-quote. Selain itu kosong. */
export function extractText(message: unknown): string {
  if (typeof message !== "object" || message === null) return "";
  const record = message as Record<string, unknown>;
  if (typeof record.conversation === "string") return record.conversation;
  const extended = record.extendedTextMessage;
  if (typeof extended === "object" && extended !== null) {
    const text = (extended as Record<string, unknown>).text;
    if (typeof text === "string") return text;
  }
  return "";
}

/** Mime voice note WhatsApp (ptt), default ogg/opus kalau tidak disebutkan. */
export function extractAudioMime(message: unknown): string | null {
  if (typeof message !== "object" || message === null) return null;
  const audio = (message as Record<string, unknown>).audioMessage;
  if (typeof audio !== "object" || audio === null) return null;
  const mime = (audio as Record<string, unknown>).mimetype;
  return typeof mime === "string" && mime ? mime : "audio/ogg";
}
