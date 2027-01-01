import { formatWhatsAppText } from "./wa-format";

/**
 * Formatter teks keluar Telegram: teks polos aman.
 * Bot tidak memakai parse_mode, jadi penanda tebal WhatsApp (*tebal*)
 * dan coret (~teks~) dibuang penandanya saja, isinya tetap. Markdown
 * rusak lebih buruk daripada teks polos yang terbaca apa adanya.
 */
export function formatTelegramText(raw: string): string {
  return formatWhatsAppText(raw)
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/~([^~\n]+)~/g, "$1");
}

/** Batas satu pesan Telegram 4096 karakter; potong di batas baris terdekat. */
export const TELEGRAM_MESSAGE_MAX_CHARS = 4000;

export function splitTelegramText(text: string): string[] {
  if (text.length <= TELEGRAM_MESSAGE_MAX_CHARS) return [text];
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > TELEGRAM_MESSAGE_MAX_CHARS) {
    const window = rest.slice(0, TELEGRAM_MESSAGE_MAX_CHARS);
    const cut = Math.max(window.lastIndexOf("\n"), window.lastIndexOf(" "));
    const at = cut > TELEGRAM_MESSAGE_MAX_CHARS / 2 ? cut : TELEGRAM_MESSAGE_MAX_CHARS;
    chunks.push(rest.slice(0, at).trimEnd());
    rest = rest.slice(at).trimStart();
  }
  if (rest) chunks.push(rest);
  return chunks;
}
