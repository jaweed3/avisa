import { getDb } from "../../db/client";
import {
  findTelegramAccountByUserId,
  updateTelegramChatId,
  type TelegramAccountRecord,
} from "../../db/repo/telegram";
import type { TelegramBotApi, TelegramMessage, TelegramUpdate } from "../../infra/telegram/api";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import { isRateLimited, recordRateLimitHit } from "../../lib/rate-limit";
import { runWithTelegramReplyContext } from "../notifications/reply-context";
import { handleWhatsAppMessage, type WaInboundDeps } from "../wa/inbound";
import { claimRegistrationCode } from "./registration";

/**
 * Adapter tipis Telegram: bukan agent kedua. Akun yang sudah terdaftar
 * diteruskan ke pipeline inbound yang sama persis dengan WhatsApp
 * (dedupe, identity, onboarding, pending, offer reply, agent) memakai
 * nomor pemetaannya; balasan kembali ke Telegram lewat konteks balasan.
 * Akun asing hanya menerima instruksi daftar dan tidak menyentuh domain.
 */

export const TELEGRAM_REGISTER_INSTRUCTION =
  "Halo, saya Avisa, asisten pelelang di TPI ini.\n\n" +
  "Akun Telegram ini belum terdaftar, jadi saya belum bisa membantu lewat chat ini. " +
  "Minta kode pendaftaran ke pelelang/admin, lalu kirim perintah ini di chat pribadi:\n\n" +
  "/daftar KODE\n\n" +
  "Kode berlaku sekali pakai dan ada masa berlakunya.";

const REGISTER_OK_MITRA =
  "Terima kasih, akun Telegram ini sudah terdaftar sebagai mitra Avisa.\n\n" +
  "Penawaran ikan akan saya kabari lewat chat ini. Kalau cocok balas YA, " +
  "kalau belum cocok balas TOLAK, atau NEGO diikuti harga usulan, misalnya NEGO 26000. " +
  "Ketik BANTUAN kapan saja ya.";

const REGISTER_OK_PELELANG =
  "Terima kasih, akun Telegram ini sudah terdaftar sebagai pelelang Avisa.\n\n" +
  'Bapak/Ibu bisa menulis seperti biasa, misalnya "tongkol 20 kilo grade A es aman", ' +
  '"laporan hari ini", atau "cek stok". Keputusan persetujuan tetap menunggu ' +
  "balasan YA/BATAL dari Bapak/Ibu. Ketik BANTUAN kapan saja ya.";

const VOICE_UNSUPPORTED_REPLY =
  "Maaf, format pesan suara itu belum bisa saya dengarkan. " +
  "Coba kirim voice note biasa dari Telegram, atau ketik pesannya ya.";

const VOICE_TOO_BIG_REPLY =
  "Maaf, pesan suaranya terlalu besar untuk saya unduh. Coba kirim lebih singkat atau ketik pesannya ya.";

const MEDIA_UNSUPPORTED_REPLY =
  "Maaf, saya baru bisa membaca pesan teks dan voice note. Ketik pesannya ya.";

const PRIVATE_CHAT_REPLY =
  "Halo, saya Avisa. Demi keamanan, pendaftaran dan percakapan Avisa hanya lewat chat pribadi dengan bot ini ya, bukan di grup.";

/** Batas unduh file Bot API 20 MB; voice note wajar jauh di bawah ini. */
const MAX_VOICE_BYTES = 20 * 1024 * 1024;

/** Format audio yang jalur STT yang sama sanggup terima. */
const SUPPORTED_AUDIO_MIME = /ogg|opus|mpeg|mp3|mp4|m4a|aac|wav|webm/i;

export interface TelegramInboundDeps extends WaInboundDeps {
  api: Pick<TelegramBotApi, "sendMessage" | "downloadFile">;
  /** Untuk test: ganti pipeline inbound (default handleWhatsAppMessage). */
  pipeline?: typeof handleWhatsAppMessage;
}

export interface TelegramInboundResult {
  status: "handled" | "ignored" | "duplicate" | "failed" | "registered" | "rejected";
  reason?: string;
}

function displayNameOf(message: TelegramMessage): string | null {
  const from = message.from;
  if (!from) return null;
  return from.username ? `@${from.username}` : (from.first_name ?? null);
}

function parseCommand(text: string): { command: string; arg: string } | null {
  const match = text.trim().match(/^\/(daftar|start|bantuan|help)(?:@\w+)?(?:\s+(.*))?$/i);
  if (!match) return null;
  return { command: (match[1] ?? "").toLowerCase(), arg: (match[2] ?? "").trim() };
}

/** Instruksi daftar untuk akun asing, dibatasi supaya bot tidak jadi alat spam. */
async function replyInstruction(
  deps: TelegramInboundDeps,
  chatId: string,
  telegramUserId: string,
  text: string,
): Promise<void> {
  const key = `telegram-instruction:${telegramUserId}`;
  if (isRateLimited(key, 5, 60_000)) return;
  recordRateLimitHit(key);
  await deps.api.sendMessage(chatId, text);
}

async function handleRegisterCommand(
  deps: TelegramInboundDeps,
  message: TelegramMessage,
  code: string,
): Promise<TelegramInboundResult> {
  const chatId = String(message.chat.id);
  const telegramUserId = String(message.from?.id ?? "");
  if (!code) {
    await replyInstruction(deps, chatId, telegramUserId, TELEGRAM_REGISTER_INSTRUCTION);
    return { status: "rejected", reason: "REGISTER_CODE_MISSING" };
  }
  const key = `telegram-register:${telegramUserId}`;
  if (isRateLimited(key, 10, 10 * 60_000)) {
    await deps.api.sendMessage(
      chatId,
      "Terlalu banyak percobaan kode. Tunggu sebentar lalu coba lagi ya.",
    );
    return { status: "rejected", reason: "REGISTER_RATE_LIMITED" };
  }
  recordRateLimitHit(key);

  const result = await claimRegistrationCode({
    code,
    telegramUserId,
    telegramChatId: chatId,
    displayName: displayNameOf(message),
  });
  switch (result.status) {
    case "claimed":
    case "already_registered": {
      const role = result.account.role === "pelelang" ? "pelelang" : "mitra";
      await deps.api.sendMessage(
        chatId,
        role === "pelelang" ? REGISTER_OK_PELELANG : REGISTER_OK_MITRA,
      );
      return { status: "registered", reason: result.status };
    }
    case "expired":
      await deps.api.sendMessage(
        chatId,
        "Kode pendaftarannya sudah kedaluwarsa. Minta kode baru ke pelelang/admin ya.",
      );
      return { status: "rejected", reason: "REGISTER_CODE_EXPIRED" };
    case "used":
      await deps.api.sendMessage(
        chatId,
        "Kode itu sudah pernah dipakai. Minta kode baru ke pelelang/admin ya.",
      );
      return { status: "rejected", reason: "REGISTER_CODE_USED" };
    default:
      await deps.api.sendMessage(
        chatId,
        "Kodenya tidak dikenali. Periksa lagi kodenya, atau minta kode baru ke pelelang/admin ya.",
      );
      return { status: "rejected", reason: "REGISTER_CODE_INVALID" };
  }
}

/**
 * Proses satu update Telegram. Offset getUpdates diurus worker; fungsi ini
 * aman dipanggil ulang untuk update yang sama (dedupe pipeline tg:... dan
 * klaim kode idempoten untuk pemiliknya).
 */
export async function handleTelegramUpdate(
  update: TelegramUpdate,
  deps: TelegramInboundDeps,
): Promise<TelegramInboundResult> {
  const message = update.message;
  if (!message?.from || message.from.is_bot) {
    return { status: "ignored", reason: "NO_MESSAGE" };
  }
  const chatId = String(message.chat.id);
  const telegramUserId = String(message.from.id);
  const text = (message.text ?? "").trim();
  const command = text ? parseCommand(text) : null;

  if (message.chat.type !== "private") {
    if (command) await deps.api.sendMessage(chatId, PRIVATE_CHAT_REPLY);
    return { status: "ignored", reason: "NOT_PRIVATE_CHAT" };
  }

  const account: TelegramAccountRecord | null = await findTelegramAccountByUserId(
    getDb(),
    telegramUserId,
  );
  const active = account?.status === "active" ? account : null;

  if (command?.command === "daftar") {
    if (active && !command.arg) {
      await deps.api.sendMessage(chatId, "Akun Telegram ini sudah terdaftar di Avisa kok.");
      return { status: "registered", reason: "already_registered" };
    }
    return handleRegisterCommand(deps, message, command.arg);
  }

  if (!active) {
    // /start KODE dari deep link bot juga diterima sebagai pendaftaran.
    if (command?.command === "start" && command.arg) {
      return handleRegisterCommand(deps, message, command.arg);
    }
    await replyInstruction(deps, chatId, telegramUserId, TELEGRAM_REGISTER_INSTRUCTION);
    return { status: "rejected", reason: "NOT_REGISTERED" };
  }

  if (active.telegramChatId !== chatId) {
    await updateTelegramChatId(getDb(), active.id, chatId);
  }

  const partnerScopeId =
    active.role === "pelelang" ? PELELANG_ID : (active.partnerId ?? PELELANG_ID);

  // Voice note: unduh lewat Bot API lalu masuk jalur STT pipeline yang sama.
  let audio: { base64: string; mimeType: string } | undefined;
  const voice = message.voice ?? message.audio;
  if (voice) {
    const mimeType = voice.mime_type ?? (message.voice ? "audio/ogg" : "");
    if (!SUPPORTED_AUDIO_MIME.test(mimeType)) {
      console.log(
        `Telegram voice format belum didukung dari user ${telegramUserId}: ${mimeType || "tanpa mime"}`,
      );
      await deps.api.sendMessage(chatId, VOICE_UNSUPPORTED_REPLY);
      return { status: "ignored", reason: "VOICE_FORMAT_UNSUPPORTED" };
    }
    if (voice.file_size && voice.file_size > MAX_VOICE_BYTES) {
      await deps.api.sendMessage(chatId, VOICE_TOO_BIG_REPLY);
      return { status: "ignored", reason: "VOICE_TOO_BIG" };
    }
    const downloaded = await deps.api.downloadFile(voice.file_id);
    audio = {
      base64: Buffer.from(downloaded.bytes).toString("base64"),
      mimeType,
    };
  } else if (!text) {
    await deps.api.sendMessage(chatId, MEDIA_UNSUPPORTED_REPLY);
    return { status: "ignored", reason: "MEDIA_UNSUPPORTED" };
  }

  const pipeline = deps.pipeline ?? handleWhatsAppMessage;
  const pipelineText = command?.command === "start" ? "bantuan" : text || (message.caption ?? "");
  const result = await runWithTelegramReplyContext({ partnerScopeId, chatId }, () =>
    pipeline(
      {
        // message_id unik per chat; prefix tg: membedakannya dari id WhatsApp.
        waMessageId: `tg:${chatId}:${message.message_id}`,
        fromPhone: active.phone,
        text: pipelineText,
        ...(audio ? { audio } : {}),
      },
      deps,
    ),
  );
  return { status: result.status, ...(result.reason ? { reason: result.reason } : {}) };
}
