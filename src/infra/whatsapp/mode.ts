export type WaMode = "simulated" | "baileys";

/** partnerId sintetis untuk notifikasi yang tujuannya pelelang, bukan mitra. */
export const PELELANG_ID = "pelelang";

/** Mode pengiriman WhatsApp. Default simulated supaya test dan demo tidak butuh nomor hidup. */
export function waMode(): WaMode {
  return process.env.WA_MODE === "baileys" ? "baileys" : "simulated";
}

/** Folder sesi Baileys (berisi database sesi). Jangan pernah di-commit. */
export function waAuthDir(): string {
  return process.env.WA_AUTH_DIR ?? ".wa-auth";
}

/** Nomor WhatsApp pelelang untuk notifikasi yang butuh keputusan. */
export function pelelangPhone(): string | null {
  const raw = process.env.WA_PELELANG_PHONE?.trim();
  return raw ? raw : null;
}
