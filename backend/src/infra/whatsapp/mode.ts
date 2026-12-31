import { env, liveEnv } from "../../config/env";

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

/** Nomor WhatsApp pelelang untuk notifikasi yang butuh keputusan. */
export function pelelangPhone(): string | null {
  return liveEnv("WA_PELELANG_PHONE") ?? null;
}

/**
 * Proxy HTTP CONNECT untuk WebSocket Baileys. WA_PROXY_URL menang;
 * kalau kosong, HTTPS_PROXY lingkungan dipakai. Di jaringan yang egress-nya
 * wajib lewat proxy, koneksi langsung gagal handshake TLS.
 */
export function waProxyUrl(): string | null {
  return liveEnv("WA_PROXY_URL") ?? liveEnv("HTTPS_PROXY") ?? null;
}
