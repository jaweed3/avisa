import { env, liveEnv } from "../../config/env";
import { normalizePhone } from "./phone";

export type WaMode = "simulated" | "baileys";

/** partnerId sintetis untuk notifikasi yang tujuannya pelelang, bukan mitra. */
export const PELELANG_ID = "pelelang";

/** Mode pengiriman WhatsApp. Default simulated supaya test dan demo tidak butuh nomor hidup. */
export function waMode(): WaMode {
  return (liveEnv("WA_MODE") ?? env.WA_MODE) === "baileys" ? "baileys" : "simulated";
}

/** Folder sesi Baileys (berisi database sesi). Jangan pernah di-commit. */
export function waAuthDir(): string {
  return liveEnv("WA_AUTH_DIR") ?? env.WA_AUTH_DIR;
}

/**
 * Semua nomor WhatsApp pelelang (WA_PELELANG_PHONE boleh berisi daftar dipisah koma).
 * Sudah dinormalisasi (62...) dan unik; notifikasi pelelang dikirim ke semua nomor ini.
 */
export function pelelangPhones(): string[] {
  const raw = liveEnv("WA_PELELANG_PHONE") ?? "";
  const normalized = raw
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => normalizePhone(part))
    .filter((part) => part.length > 0);
  return [...new Set(normalized)];
}

/** Nomor WhatsApp pelelang utama (nomor pertama) untuk notifikasi yang butuh keputusan. */
export function pelelangPhone(): string | null {
  return pelelangPhones()[0] ?? null;
}

/** Apakah nomor (dalam format apa pun) termasuk nomor pelelang terdaftar. */
export function isPelelangPhone(phoneRaw: string): boolean {
  const phone = normalizePhone(phoneRaw);
  if (!phone) return false;
  return pelelangPhones().includes(phone);
}

/**
 * Proxy HTTP CONNECT untuk WebSocket Baileys. WA_PROXY_URL menang;
 * kalau kosong, HTTPS_PROXY lingkungan dipakai. Di jaringan yang egress-nya
 * wajib lewat proxy, koneksi langsung gagal handshake TLS.
 */
export function waProxyUrl(): string | null {
  return liveEnv("WA_PROXY_URL") ?? liveEnv("HTTPS_PROXY") ?? null;
}
