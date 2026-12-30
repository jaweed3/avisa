import { handleInboundMessage } from "../modules/offers/inbound";
import { startScheduler } from "./scheduler";
import { createBaileysSender } from "../infra/whatsapp/baileys/sender";
import { connectWhatsApp } from "../infra/whatsapp/baileys/socket";

/**
 * Nyalakan koneksi WhatsApp (Baileys) + scheduler proses latar.
 * Pesan masuk mitra diproses lewat handleInboundMessage, outbox dikirim scheduler.
 */
export async function startWhatsAppWorker(): Promise<{ stop(): Promise<void> }> {
  const sock = await connectWhatsApp({
    onMessage: async (message) => {
      const result = await handleInboundMessage(message);
      console.log(
        `WA masuk dari ${message.fromPhone} (${message.waMessageId}): ${result.status}` +
          (result.reason ? ` - ${result.reason}` : ""),
      );
    },
  });
  const scheduler = startScheduler({ sender: createBaileysSender(sock) });
  return {
    stop: async () => {
      scheduler.stop();
      await sock.end(undefined);
    },
  };
}
