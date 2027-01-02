import { env, liveEnvNumber } from "../../../config/env";
import { normalizePhone } from "../phone";
import { wahaBaseUrl, wahaHeaders, wahaSession } from "./config";

export interface WahaSenderOptions {
  /** Jeda minimum antar pesan (ms). Default dari env WA_SEND_INTERVAL_MS atau 1500. */
  delayMs?: number;
  /** Override fetch untuk pengujian unit tanpa server WAHA hidup. */
  fetchFn?: typeof fetch;
}

const SEND_TIMEOUT_MS = 15_000;

function resolveDelay(delayMs: number | undefined): number {
  if (typeof delayMs === "number" && Number.isFinite(delayMs)) return delayMs;
  const fromEnv = liveEnvNumber("WA_SEND_INTERVAL_MS", env.WA_SEND_INTERVAL_MS);
  return Number.isFinite(fromEnv) ? fromEnv : 1500;
}

/** Pengirim teks WhatsApp via WAHA HTTP API (engine GOWS). Cocok dengan kontrak TextSender. */
export function createWahaSender(options: WahaSenderOptions = {}): {
  sendText(phone: string, text: string): Promise<void>;
} {
  const delayMs = resolveDelay(options.delayMs);
  const fetchImpl = options.fetchFn ?? fetch;
  let lastSentAt = 0;

  return {
    async sendText(phone: string, text: string): Promise<void> {
      const digits = normalizePhone(phone);
      if (!digits) throw new Error("Nomor tujuan kosong, pesan tidak dikirim.");

      const waitMs = delayMs - (Date.now() - lastSentAt);
      if (delayMs > 0 && waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));

      const url = `${wahaBaseUrl()}/api/sendText`;
      const response = await fetchImpl(url, {
        method: "POST",
        headers: wahaHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          session: wahaSession(),
          chatId: `${digits}@c.us`,
          text,
        }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      lastSentAt = Date.now();

      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error(
          `WAHA sendText ke ${digits} gagal (HTTP ${response.status}): ${detail.slice(0, 200)}`,
        );
      }
    },
  };
}
