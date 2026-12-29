import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import makeWASocket, {
  Browsers,
  DisconnectReason,
  makeCacheableSignalKeyStore,
  useSqliteAuthState,
  type WASocket,
} from "baileys";
import { HttpsProxyAgent } from "https-proxy-agent";
import qrcode from "qrcode-terminal";
import { waAuthDir, waProxyUrl } from "../mode";

export interface InboundWhatsAppMessage {
  waMessageId: string;
  fromPhone: string;
  text: string;
}

export interface ConnectOptions {
  authDir?: string;
  /** Nomor (digit, kode negara) untuk pairing lewat kode 8 karakter, bukan QR. */
  pairingNumber?: string;
  onMessage?: (message: InboundWhatsAppMessage) => Promise<void> | void;
  onOpen?: (sock: WASocket) => Promise<void> | void;
}

/**
 * Kode putus yang dianggap final: Baileys berhenti reconnect, manusia harus turun tangan
 * (pairing ulang atau nomor diblokir). Sumber: baileys.wiki/production.
 */
const FATAL_DISCONNECT_CODES = new Set<number>([
  DisconnectReason.loggedOut,
  DisconnectReason.forbidden,
  DisconnectReason.multideviceMismatch,
  DisconnectReason.connectionReplaced,
]);

/** Logger Baileys: error tetap kelihatan, sisanya senyap supaya output demo bersih. */
interface BaileysLogger {
  level: string;
  child(obj: Record<string, unknown>): BaileysLogger;
  trace(obj: unknown, msg?: string): void;
  debug(obj: unknown, msg?: string): void;
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
  error(obj: unknown, msg?: string): void;
}

function createLogger(): BaileysLogger {
  const logger: BaileysLogger = {
    level: "warn",
    child: () => logger,
    trace: () => {},
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: (obj, msg) => console.error("[whatsapp]", msg ?? JSON.stringify(obj)),
  };
  return logger;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Status code Baileys ada di Boom (`output.statusCode`); fallback ke `code`. */
function disconnectCode(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const output = (error as { output?: unknown }).output;
  if (typeof output === "object" && output !== null) {
    const statusCode = (output as { statusCode?: unknown }).statusCode;
    if (typeof statusCode === "number") return statusCode;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "number" ? code : undefined;
}

/**
 * Nomor telepon dari JID WhatsApp: `6281234567890:12@s.whatsapp.net` -> `6281234567890`.
 * JID non-nomor (grup `@g.us`, `@lid`, broadcast) ditolak supaya tidak salah petakan mitra.
 */
export function phoneFromJid(jid: string): string | null {
  if (!jid) return null;
  const [userPart, domain] = jid.split("@");
  if (!userPart || !domain) return null;
  if (domain !== "s.whatsapp.net" && domain !== "c.us") return null;
  const digits = (userPart.split(":")[0] ?? "").replace(/\D/g, "");
  return digits.length > 0 ? digits : null;
}

/** Teks dari pesan WhatsApp: teks biasa atau balasan ber-quote. Selain itu kosong. */
export function extractText(message: unknown): string {
  if (typeof message !== "object" || message === null) return "";
  const record = message as Record<string, unknown>;
  if (typeof record.conversation === "string") return record.conversation;
  const extended = record.extendedTextMessage;
  if (typeof extended === "object" && extended !== null) {
    const text = (extended as Record<string, unknown>).text;
    if (typeof text === "string") return text;
  }
  return "";
}

const digitsOnly = (raw: string): string => raw.replace(/\D/g, "");

/**
 * Buka koneksi WhatsApp (Baileys) dan sambungkan event-nya.
 *
 * Sesi disimpan di SQLite (`useSqliteAuthState`, driver bun:sqlite bawaan) karena
 * `useMultiFileAuthState` sudah deprecated untuk production (ribuan file kecil, tulis
 * tidak atomik). Socket dibuat `autoConnect: false` supaya Baileys sendiri yang mengurus
 * reconnect; kita hanya melaporkan dan berhenti memaksa pada kode putus yang final.
 */
export async function connectWhatsApp(options: ConnectOptions = {}): Promise<WASocket> {
  const authDir = options.authDir ?? waAuthDir();
  await mkdir(authDir, { recursive: true });
  const { state, saveCreds } = await useSqliteAuthState({
    dbPath: join(authDir, "session.db"),
  });

  const logger = createLogger();
  const proxyUrl = waProxyUrl();
  const agent = proxyUrl ? new HttpsProxyAgent(proxyUrl) : undefined;
  const sock = makeWASocket({
    auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
    browser: Browsers.ubuntu("Chrome"),
    logger,
    autoConnect: false,
    markOnlineOnConnect: false,
    ...(agent ? { agent, fetchAgent: agent } : {}),
  });

  sock.ev.on("creds.update", saveCreds);

  let pairingRequested = false;

  const handleUpdate = async (update: {
    connection?: "open" | "connecting" | "close";
    qr?: string;
    lastDisconnect?: { error?: unknown };
  }): Promise<void> => {
    const { connection, qr, lastDisconnect } = update;

    // Request pairing code baru boleh setelah update `qr` pertama (baileys.wiki/authentication/pairing-code).
    if (qr && options.pairingNumber && !pairingRequested && !sock.authState.creds.registered) {
      pairingRequested = true;
      try {
        const code = await sock.requestPairingCode(digitsOnly(options.pairingNumber));
        console.log(`Kode pairing WhatsApp: ${code}`);
        console.log(
          "Buka WhatsApp > Perangkat Tertaut > Tautkan dengan nomor telepon, lalu masukkan kode itu.",
        );
      } catch (error) {
        pairingRequested = false;
        console.error(`Gagal meminta kode pairing: ${errorMessage(error)}`);
      }
      return;
    }

    if (qr) {
      console.log("Scan QR di WhatsApp > Perangkat Tertaut > Tautkan perangkat:");
      qrcode.generate(qr, { small: true });
      return;
    }

    if (connection === "open") {
      console.log(`WhatsApp TERHUBUNG sebagai ${sock.user?.id ?? "(tidak diketahui)"}`);
      await options.onOpen?.(sock);
      return;
    }

    if (connection === "close") {
      const code = disconnectCode(lastDisconnect?.error);
      if (code !== undefined && FATAL_DISCONNECT_CODES.has(code)) {
        console.error(
          `Koneksi WhatsApp ditutup dengan kode ${code}. Baileys tidak reconnect otomatis; perlu pairing ulang atau nomor diblokir.`,
        );
      } else {
        console.warn(
          `Koneksi WhatsApp tertutup (kode ${code ?? "?"}); Baileys reconnect otomatis bila memungkinkan.`,
        );
      }
    }
  };

  sock.ev.on("connection.update", (update) => {
    void handleUpdate(update).catch((error) => {
      console.error(`Gagal memproses update koneksi WhatsApp: ${errorMessage(error)}`);
    });
  });

  sock.ev.on("messages.upsert", ({ messages, type }) => {
    if (type !== "notify") return;
    for (const message of messages) {
      const waMessageId = message.key.id;
      if (!waMessageId || message.key.fromMe) continue;
      // Sebagian akun memakai LID: remoteJid berupa @lid dan nomor asli ada di remoteJidAlt.
      const fromPhone =
        phoneFromJid(message.key.remoteJid ?? "") ?? phoneFromJid(message.key.remoteJidAlt ?? "");
      if (!fromPhone) {
        console.log(
          `Pesan WhatsApp tanpa nomor pengirim dikenali (jid ${message.key.remoteJid ?? "-"}), dilewati.`,
        );
        continue;
      }
      const text = extractText(message.message).trim();
      if (!text) {
        const kinds = Object.keys(message.message ?? {}).join(",") || "kosong";
        console.log(`Pesan WhatsApp dari ${fromPhone} tanpa teks (${kinds}), dilewati.`);
        continue;
      }
      if (!options.onMessage) continue;
      void Promise.resolve(options.onMessage({ waMessageId, fromPhone, text })).catch((error) => {
        console.error(`Gagal memproses pesan WhatsApp ${waMessageId}: ${errorMessage(error)}`);
      });
    }
  });

  await sock.connect();
  return sock;
}
