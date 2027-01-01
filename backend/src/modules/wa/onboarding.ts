import { findPartnerPhone } from "../../db/repo/partners";
import { findActiveTelegramByPartnerId } from "../../db/repo/telegram";
import { claimWaOnboarding } from "../../db/repo/wa";
import type { Executor } from "../../db/types";
import { telegramEnabled } from "../../infra/telegram/config";
import { normalizePhone } from "../../infra/whatsapp/phone";
import { currentTelegramReplyContext } from "../notifications/reply-context";
import { enqueueNotification } from "../notifications/service";

/**
 * Perkenalan pertama Avisa, sekali per nomor+peran. Aktor Telegram memakai
 * nomor pemetaannya sebagai kunci, jadi intro Telegram juga tepat sekali
 * dan terpisah dari intro WhatsApp orang yang sama.
 * Dipicu kontak pertama dua arah: pesan masuk pertama dari aktor terdaftar,
 * dan penawaran pertama ke mitra. Aktor tidak terdaftar tidak pernah sampai
 * sini, jadi tidak ada jalur spam ke nomor/chat asing.
 */

function mitraOnboardingMessage(channel: "whatsapp" | "telegram"): string {
  const via = channel === "telegram" ? "Telegram" : "WhatsApp";
  return (
    "Halo Pak/Bu, saya Avisa, asisten pelelang di TPI ini.\n\n" +
    `Saya akan mengabari penawaran ikan lewat ${via} ini. ` +
    "Kalau cocok, Bapak/Ibu cukup balas YA. Kalau belum cocok, balas TOLAK, " +
    "atau NEGO diikuti harga usulan, misalnya NEGO 26000.\n\n" +
    "Ketik BANTUAN kapan saja kalau mau lihat contoh perintahnya ya."
  );
}

export const MITRA_ONBOARDING_MESSAGE = mitraOnboardingMessage("whatsapp");

export const PELELANG_ONBOARDING_MESSAGE =
  "Halo Pak/Bu, saya Avisa. Saya bantu catat tangkapan, susun alokasi, " +
  "kabari mitra, dan jaga nego supaya tetap dalam batas yang Bapak/Ibu tetapkan.\n\n" +
  "Keputusan persetujuan, pembayaran, dan pembatalan tetap di tangan Bapak/Ibu, " +
  "saya tidak akan menjalankannya sendiri.\n\n" +
  'Contohnya, Bapak/Ibu bisa menulis "tongkol 20 kilo grade A es aman", ' +
  '"laporan hari ini", atau "cek stok". Ketik BANTUAN kapan saja ya.';

export function onboardingMessage(
  role: "mitra" | "pelelang",
  channel: "whatsapp" | "telegram" = "whatsapp",
): string {
  return role === "pelelang" ? PELELANG_ONBOARDING_MESSAGE : mitraOnboardingMessage(channel);
}

/**
 * Pastikan intro untuk nomor+peran ini sudah diantrekan tepat sekali.
 * Mengembalikan true bila pemanggilan inilah yang pertama. Kanal mengikuti
 * konteks balasan: pesan pertama dari Telegram menerima intro di Telegram.
 */
export async function ensureWaOnboarding(
  exec: Executor,
  input: { phone: string; role: "mitra" | "pelelang"; partnerScopeId: string },
): Promise<boolean> {
  const phone = normalizePhone(input.phone);
  if (!phone) return false;
  const claimed = await claimWaOnboarding(exec, {
    phone,
    role: input.role,
    partnerId: input.role === "mitra" ? input.partnerScopeId : null,
  });
  if (!claimed) return false;
  const replyContext = currentTelegramReplyContext();
  const viaTelegram = replyContext?.partnerScopeId === input.partnerScopeId;
  await enqueueNotification(exec, {
    partnerId: input.partnerScopeId,
    targetPhone: phone,
    text: onboardingMessage(input.role, viaTelegram ? "telegram" : "whatsapp"),
    // Dedupe outbox adalah pengaman race: dua klaim bersamaan tetap satu pesan.
    dedupeKey: `onboarding:${phone}:${input.role}`,
  });
  return true;
}

/** Intro mitra sebelum penawaran pertama dikirim ke alamatnya (WhatsApp atau Telegram). */
export async function ensurePartnerOnboarding(exec: Executor, partnerId: string): Promise<boolean> {
  const phone = await findPartnerPhone(exec, partnerId);
  if (phone) {
    return ensureWaOnboarding(exec, { phone, role: "mitra", partnerScopeId: partnerId });
  }
  if (!telegramEnabled()) return false;
  const [account] = await findActiveTelegramByPartnerId(exec, partnerId);
  if (!account) return false;
  const claimed = await claimWaOnboarding(exec, {
    phone: account.phone,
    role: "mitra",
    partnerId,
  });
  if (!claimed) return false;
  await enqueueNotification(exec, {
    partnerId,
    channel: "telegram",
    targetChatId: account.telegramChatId,
    text: onboardingMessage("mitra", "telegram"),
    dedupeKey: `onboarding:${account.phone}:mitra`,
  });
  return true;
}
