import { createBaileysSender } from "../src/infra/whatsapp/baileys/sender";
import { connectWhatsApp } from "../src/infra/whatsapp/baileys/socket";
import { waAuthDir } from "../src/infra/whatsapp/mode";

/**
 * Pairing perangkat WhatsApp sekali saja. Sesi tersimpan di WA_AUTH_DIR (SQLite),
 * setelah itu `bun scripts/wa-pair.ts` tanpa argumen cukup untuk reconnect.
 *
 * Pemakaian:
 *   bun scripts/wa-pair.ts 6281234567890              # pairing lewat kode 8 karakter
 *   bun scripts/wa-pair.ts                            # pairing lewat QR
 *   bun scripts/wa-pair.ts 6281234567890 --test 628...  # sekalian kirim pesan uji
 */
const args = process.argv.slice(2);
let pairingNumber = "";
let testNumber = "";

for (let i = 0; i < args.length; i++) {
  const arg = args[i] ?? "";
  if (arg === "--test") {
    testNumber = args[i + 1] ?? "";
    i += 1;
  } else if (arg && !arg.startsWith("--")) {
    pairingNumber = arg;
  }
}

const TIMEOUT_MS = 5 * 60_000;
let finished = false;

function finish(code: number): never {
  if (finished) process.exit(code);
  finished = true;
  process.exit(code);
}

const timeout = setTimeout(() => {
  console.error(`Pairing belum selesai dalam ${TIMEOUT_MS / 60_000} menit, dibatalkan.`);
  finish(1);
}, TIMEOUT_MS);

let failed = false;

try {
  const sock = await connectWhatsApp({
    authDir: waAuthDir(),
    pairingNumber: pairingNumber || undefined,
    onOpen: async (socket) => {
      console.log(`TERHUBUNG sebagai ${socket.user?.id ?? "(tidak diketahui)"}`);
      if (testNumber) {
        try {
          await createBaileysSender(socket).sendText(
            testNumber,
            "Avisa: pairing berhasil, ini pesan uji.",
          );
          console.log(`Pesan uji terkirim ke ${testNumber}.`);
        } catch (error) {
          failed = true;
          const message = error instanceof Error ? error.message : String(error);
          console.error(`Gagal mengirim pesan uji: ${message}`);
        }
      }
      clearTimeout(timeout);
      await socket.end(undefined);
      finish(failed ? 1 : 0);
    },
  });

  // Socket tetap hidup sampai connection.update memanggil onOpen atau timeout.
  void sock;
} catch (error) {
  clearTimeout(timeout);
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Pairing gagal: ${message}`);
  finish(1);
}
