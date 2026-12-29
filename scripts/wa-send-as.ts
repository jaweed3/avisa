import { createBaileysSender } from "../src/infra/whatsapp/baileys/sender";
import { connectWhatsApp } from "../src/infra/whatsapp/baileys/socket";
import { waAuthDir } from "../src/infra/whatsapp/mode";

/**
 * Kirim satu pesan WhatsApp dari sesi WA_AUTH_DIR yang sudah pairing.
 * Dipakai untuk test dua nomor: sesi bot dan sesi mitra dipisah foldernya.
 *
 * Pemakaian:
 *   WA_AUTH_DIR=.wa-auth-partner bun scripts/wa-send-as.ts 6281234567890 "ya saya ambil #abcdef"
 */
const [to, ...textParts] = process.argv.slice(2);
const text = textParts.join(" ").trim();

if (!to || !text) {
  console.error('Pemakaian: bun scripts/wa-send-as.ts <nomor-tujuan> "teks pesan"');
  process.exit(1);
}

const TIMEOUT_MS = 60_000;
let finished = false;

function finish(code: number): never {
  if (finished) process.exit(code);
  finished = true;
  process.exit(code);
}

const timeout = setTimeout(() => {
  console.error("Koneksi WhatsApp belum terbuka dalam 60 detik, dibatalkan.");
  finish(1);
}, TIMEOUT_MS);

try {
  await connectWhatsApp({
    authDir: waAuthDir(),
    onOpen: async (socket) => {
      try {
        await createBaileysSender(socket).sendText(to, text);
        console.log(`Pesan terkirim ke ${to}.`);
        clearTimeout(timeout);
        await socket.end(undefined);
        finish(0);
      } catch (error) {
        clearTimeout(timeout);
        const message = error instanceof Error ? error.message : String(error);
        console.error(`Gagal mengirim pesan: ${message}`);
        finish(1);
      }
    },
  });
} catch (error) {
  clearTimeout(timeout);
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Koneksi WhatsApp gagal: ${message}`);
  finish(1);
}
