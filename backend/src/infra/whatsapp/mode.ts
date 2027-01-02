import { env, liveEnv } from "../../config/env";
import { normalizePhone } from "./phone";

export type WaMode = "simulated" | "waha";

/** partnerId sintetis untuk notifikasi yang tujuannya pelelang, bukan mitra. */
export const PELELANG_ID = "pelelang";

/** Mode pengiriman WhatsApp. Default simulated supaya test dan demo tidak butuh WAHA hidup. */
export function waMode(): WaMode {
  return (liveEnv("WA_MODE") ?? env.WA_MODE) === "waha" ? "waha" : "simulated";
}

/**
 * Benih bootstrap nomor WhatsApp pelelang dari env (daftar dipisah koma).
 * Sumber kebenaran sesudahnya database (wa_accounts); lihat
 * modules/wa/pelelang-phones.ts. Sudah dinormalisasi (62...) dan unik.
 */
export function envPelelangPhones(): string[] {
  const raw = liveEnv("WA_PELELANG_PHONE") ?? "";
  const normalized = raw
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => normalizePhone(part))
    .filter((part) => part.length > 0);
  return [...new Set(normalized)];
}
