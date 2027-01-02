/** Kontrak pengirim pesan teks. Implementasi nyata ada di waha/sender.ts. */
export interface TextSender {
  sendText(phone: string, text: string): Promise<void>;
}
