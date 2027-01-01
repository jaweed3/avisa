import { liveEnv } from "../../config/env";

/**
 * Konfigurasi kanal Telegram dibaca saat pemanggilan (pola waMode):
 * test boleh mengubah process.env di tengah jalan, dan token kosong
 * berarti kanal mati bersih tanpa worker, tanpa polling, tanpa routing.
 * Token tidak pernah dilog atau ditampilkan di mana pun.
 */
export function telegramBotToken(): string {
  return liveEnv("TELEGRAM_BOT_TOKEN") ?? "";
}

export function telegramEnabled(): boolean {
  if (!telegramBotToken()) return false;
  const raw = liveEnv("TELEGRAM_ENABLED");
  return raw === undefined || (raw !== "0" && raw.toLowerCase() !== "false");
}
