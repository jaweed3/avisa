import { isKnownWaNumber } from "../modules/wa/identity";
import { handleWhatsAppMessage } from "../modules/wa/inbound";
import { startScheduler } from "./scheduler";
import { createBaileysSender } from "../infra/whatsapp/baileys/sender";
import { connectWhatsApp } from "../infra/whatsapp/baileys/socket";

/**
 * Nyalakan koneksi WhatsApp (Baileys) + scheduler proses latar.
 * Pesan masuk (mitra maupun pelelang) diproses lewat handleWhatsAppMessage:
 * balasan penawaran deterministik dulu, sisanya agent; outbox dikirim scheduler.
 */
export async function startWhatsAppWorker(): Promise<{ stop(): Promise<void> }> {
  const sock = await connectWhatsApp({
    isRegisteredNumber: isKnownWaNumber,
    onMessage: async (message) => {
      const result = await handleWhatsAppMessage(message);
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
