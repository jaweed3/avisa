/**
 * Batas domain yang dipakai lintas layer (validasi HTTP, router WA, worker).
 * Satu sumber supaya angka batas tidak tersebar sebagai magic number.
 */

/** Batas nominal rupiah pada validasi input. */
export const MAX_MONEY = 1_000_000_000;

/** Batas berat (kg) pada validasi input. */
export const MAX_KG = 1_000_000;

/** Panjang maksimal pesan teks masuk (termasuk transkrip voice note). */
export const MAX_INBOUND_TEXT_CHARS = 2000;

/** Ukuran maksimal voice note WhatsApp yang diunduh & ditranskripsi (10 MB). */
export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

/** Ukuran maksimal foto nota WhatsApp yang diunduh untuk OCR (5 MB). */
export const MAX_WA_IMAGE_BYTES = 5 * 1024 * 1024;

/** Jumlah giliran percakapan terakhir yang dikirim sebagai riwayat ke agent. */
export const WA_HISTORY_LIMIT = 8;

/** Jendela riwayat percakapan WhatsApp (menit). */
export const WA_HISTORY_WINDOW_MINUTES = 24 * 60;

/** Batas panjang balasan agent di WhatsApp. */
export const WA_REPLY_MAX_CHARS = 3500;

/** Masa berlaku permintaan konfirmasi manusia di chat (menit). */
export const PENDING_ACTION_TTL_MINUTES = 10;
