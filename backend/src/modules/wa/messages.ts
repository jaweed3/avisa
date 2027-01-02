import type { WaTurn } from "../../db/repo/wa";
import { WA_HISTORY_LIMIT, WA_REPLY_MAX_CHARS } from "../../shared/limits";

/** Perintah bantuan cepat tanpa LLM. */
export const HELP_COMMANDS = new Set(["bantuan", "help", "menu", "start", "/help", "info"]);

export const HELP_REPLY =
  "Bapak/Ibu bisa menulis seperti biasa saja, misalnya:\n\n" +
  '• "laporan hari ini" atau "cek stok" untuk pelelang\n' +
  '• "penawaran saya", "ya saya ambil", atau "nego 28000" untuk mitra\n' +
  '• "batalkan" atau "bantuan"\n\n' +
  "Saya bantu catat dan jalankan yang bisa saya jalankan. " +
  "Keputusan persetujuan, pembayaran, pembatalan, dan turun grade tetap menunggu pelelang ya.";

export const AGENT_DISABLED_REPLY =
  "Maaf, saya sedang dimatikan sementara oleh pengelola. Balasan penawaran YA, TOLAK, atau NEGO tetap saya proses kok.";

/** Balasan agent tanpa teks (model berhenti tanpa jawaban) → pesan deterministik. */
export const EMPTY_AGENT_REPLY =
  "Maaf, saya belum bisa menjawab pesan itu. Coba ulangi dengan kalimat yang lebih jelas ya.";

export const VOICE_EMPTY_REPLY =
  "Maaf, pesan suara Bapak/Ibu belum terdengar jelas. Coba kirim ulang atau ketik pesannya ya.";

export const VOICE_FAILED_PREFIX = "Maaf, pesan suara belum bisa ditranskripsi: ";
export const VOICE_FAILED_SUFFIX = " Silakan ketik pesannya atau kirim ulang.";

export const VOICE_TOO_LONG_REPLY =
  "Maaf, pesan suara Bapak/Ibu terlalu panjang untuk diproses. Mohon kirim lebih singkat atau ketik pesannya.";

export const PHOTO_DISABLED_REPLY =
  "Maaf, fitur foto nota sedang dimatikan sementara. Silakan ketik atau kirim suara ya.";

export const PHOTO_ROLE_REPLY =
  "Maaf, foto nota hanya diproses untuk nomor pelelang. Untuk penawaran, balas teks seperti YA, TOLAK, atau NEGO ya.";

export const PHOTO_UNSUPPORTED_REPLY =
  "Maaf, format gambar itu belum didukung. Kirim JPG, PNG, atau WebP ya.";

export const PHOTO_RATE_LIMITED_REPLY =
  "Maaf, foto nota yang dikirim terlalu cepat. Tunggu sebentar lalu kirim ulang ya.";

export const PHOTO_DAILY_LIMIT_REPLY =
  "Maaf, batas foto nota hari ini sudah tercapai. Silakan ketik atau kirim suara ya.";

export const PHOTO_EMPTY_REPLY =
  "Maaf, foto nota Bapak/Ibu belum terbaca jelas. Coba foto ulang dengan pencahayaan cukup, atau ketik saja ya.";

export const PHOTO_TOO_LONG_REPLY =
  "Maaf, teks nota yang terbaca terlalu panjang untuk diproses. Mohon foto lebih fokus ke tabel timbangan atau ketik ringkasannya.";

export const PHOTO_FAILED_REPLY =
  "Maaf, foto nota belum bisa diproses karena layanan OCR sedang gangguan. Silakan ketik atau kirim suara ya.";

/** Batas aman satu balasan WhatsApp keluar. */
export function truncateReply(text: string): string {
  if (text.length <= WA_REPLY_MAX_CHARS) return text;
  return `${text.slice(0, WA_REPLY_MAX_CHARS - 20)}\n… (dipotong)`;
}

/** Ubah riwayat jadi format pesan untuk ai-service (DATA, bukan instruksi). */
export function toHistory(turns: WaTurn[]): Array<{ role: "user" | "assistant"; content: string }> {
  return turns
    .filter((turn) => turn.text.trim().length > 0)
    .slice(-WA_HISTORY_LIMIT)
    .map((turn) => ({
      role: turn.direction === "in" ? ("user" as const) : ("assistant" as const),
      content: turn.text.slice(0, 1200),
    }));
}
