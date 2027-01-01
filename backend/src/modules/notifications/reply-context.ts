import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Konteks balasan kanal asal. Saat adapter Telegram menjalankan pipeline
 * inbound yang sama dengan WhatsApp, semua notifikasi keluar untuk aktor
 * yang sedang menulis diarahkan kembali ke chat Telegram-nya, termasuk
 * pesan domain yang dibuat di tengah pemrosesan (konfirmasi deal, rencana
 * alokasi, onboarding). Notifikasi untuk pihak lain tidak ikut konteks ini
 * dan mengikuti aturan routing proaktif di notifications/service.
 */
export interface TelegramReplyContext {
  /** partnerId mitra atau PELELANG_ID, sama seperti partnerScopeId pipeline. */
  partnerScopeId: string;
  chatId: string;
}

const storage = new AsyncLocalStorage<TelegramReplyContext>();

export function runWithTelegramReplyContext<T>(
  context: TelegramReplyContext,
  run: () => Promise<T>,
): Promise<T> {
  return storage.run(context, run);
}

export function currentTelegramReplyContext(): TelegramReplyContext | undefined {
  return storage.getStore();
}
