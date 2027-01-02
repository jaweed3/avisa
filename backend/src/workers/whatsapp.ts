import { wahaBaseUrl, wahaSession } from "../infra/whatsapp/waha/config";
import { createWahaSender } from "../infra/whatsapp/waha/sender";
import { startScheduler } from "./scheduler";

/**
 * Nyalakan pengirim keluar WhatsApp via WAHA (engine GOWS) + scheduler proses latar.
 * Pesan masuk tiba lewat webhook HTTP POST /api/wa/webhook.
 */
export async function startWhatsAppWorker(): Promise<{ stop(): Promise<void> }> {
  const baseUrl = wahaBaseUrl();
  const session = wahaSession();
  const reachable = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(2_000) })
    .then((res) => res.ok)
    .catch(() => false);
  if (!reachable) {
    console.warn(`WAHA belum terjangkau di ${baseUrl} (session=${session}); retry lewat outbox.`);
  }
  const scheduler = startScheduler({ sender: createWahaSender() });
  return {
    stop: async () => {
      scheduler.stop();
    },
  };
}
