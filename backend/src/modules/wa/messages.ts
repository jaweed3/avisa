import type { WaTurn } from "../../db/repo/wa";
import { WA_HISTORY_LIMIT, WA_REPLY_MAX_CHARS } from "../../shared/limits";

/** Perintah bantuan cepat tanpa LLM. */
export const HELP_COMMANDS = new Set(["bantuan", "help", "menu", "start", "/help", "info"]);

export const HELP_REPLY =
  "Halo, ini Avisa. Bapak/Ibu bisa menulis seperti biasa saja, misalnya:\n\n" +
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
