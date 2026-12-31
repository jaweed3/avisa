import type { WASocket } from "baileys";
import { normalizePhone } from "../phone";
import { env, liveEnvNumber } from "../../../config/env";

export interface BaileysSenderOptions {
  /** Jeda minimum antar pesan (ms). Default dari env WA_SEND_INTERVAL_MS atau 1500. */
  delayMs?: number;
}

function resolveDelay(delayMs: number | undefined): number {
  if (typeof delayMs === "number" && Number.isFinite(delayMs)) return delayMs;
  const fromEnv = liveEnvNumber("WA_SEND_INTERVAL_MS", env.WA_SEND_INTERVAL_MS);
  return Number.isFinite(fromEnv) ? fromEnv : 1500;
}

/** Bentuk balikannya cocok struktural dengan TextSender di ../transport.ts. */
export function createBaileysSender(
  sock: WASocket,
  options: BaileysSenderOptions = {},
): { sendText(phone: string, text: string): Promise<void> } {
  const delayMs = resolveDelay(options.delayMs);
  let lastSentAt = 0;

  return {
    async sendText(phone: string, text: string): Promise<void> {
      const digits = normalizePhone(phone);
      if (!digits) throw new Error("Nomor tujuan kosong, pesan tidak dikirim.");
      const waitMs = delayMs - (Date.now() - lastSentAt);
      if (delayMs > 0 && waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
      const sent = await sock.sendMessage(`${digits}@s.whatsapp.net`, { text });
      lastSentAt = Date.now();
      if (!sent) {
        throw new Error(`Pesan ke ${digits} gagal dikirim: WhatsApp tidak mengembalikan id pesan.`);
      }
    },
  };
}
