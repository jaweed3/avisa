import { getDb } from "../db/client";
import { getTelegramOffset, setTelegramOffset } from "../db/repo/telegram";
import { createTelegramBotApi, TelegramApiError, type TelegramBotApi } from "../infra/telegram/api";
import { telegramBotToken, telegramEnabled } from "../infra/telegram/config";
import { handleTelegramUpdate, type TelegramInboundDeps } from "../modules/telegram/inbound";
import { flushTelegramOutbox } from "../modules/telegram/outbound";

/**
 * Worker Telegram: long polling getUpdates dengan offset persisten plus
 * pengirim outbox kanal telegram. Hanya hidup bila TELEGRAM_BOT_TOKEN
 * terisi (dan TELEGRAM_ENABLED tidak 0); token kosong = mati bersih,
 * tidak ada polling dan tidak ada routing ke Telegram.
 */

export interface TelegramWorkerOptions {
  /** Untuk test: mock Bot API. Default klien asli dari token env. */
  api?: TelegramBotApi;
  /** Detik long polling per getUpdates. */
  pollTimeoutSeconds?: number;
  /** Interval flush outbox telegram. */
  flushIntervalMs?: number;
  deps?: Omit<TelegramInboundDeps, "api">;
}

/**
 * Satu putaran polling: ambil update sejak offset tersimpan, proses
 * berurutan, simpan offset sesudah tiap update. Update yang gagal diproses
 * dicoba lagi putaran berikutnya (dedupe pipeline menjaga dobel), kecuali
 * sudah gagal berulang kali: offset dilewatkan supaya satu update rusak
 * tidak memblokir kanal selamanya.
 */
const MAX_UPDATE_FAILURES = 3;
const updateFailures = new Map<number, number>();

export async function pollTelegramOnce(
  api: TelegramBotApi,
  opts: { pollTimeoutSeconds?: number; deps?: Omit<TelegramInboundDeps, "api"> } = {},
): Promise<{ processed: number; offset: number }> {
  const db = getDb();
  let offset = await getTelegramOffset(db);
  const updates = await api.getUpdates(offset, opts.pollTimeoutSeconds ?? 25);
  let processed = 0;
  for (const update of updates) {
    try {
      const result = await handleTelegramUpdate(update, { api, ...opts.deps });
      console.log(
        `Telegram update ${update.update_id}: ${result.status}` +
          (result.reason ? ` - ${result.reason}` : ""),
      );
      updateFailures.delete(update.update_id);
    } catch (error) {
      const failures = (updateFailures.get(update.update_id) ?? 0) + 1;
      updateFailures.set(update.update_id, failures);
      console.error(
        `Telegram update ${update.update_id} gagal diproses (${failures}x): ` +
          (error instanceof Error ? error.message : String(error)),
      );
      if (failures < MAX_UPDATE_FAILURES) break;
      console.error(
        `Telegram update ${update.update_id} dilewati setelah ${failures}x gagal supaya kanal tidak macet.`,
      );
      updateFailures.delete(update.update_id);
    }
    offset = update.update_id + 1;
    await setTelegramOffset(db, offset);
    processed += 1;
  }
  return { processed, offset };
}

export function startTelegramWorker(
  options: TelegramWorkerOptions = {},
): { stop(): Promise<void> } | null {
  if (!options.api && !telegramEnabled()) return null;
  const api = options.api ?? createTelegramBotApi(telegramBotToken());
  let stopped = false;
  let backoffMs = 1000;

  const flushTimer = setInterval(() => {
    void flushTelegramOutbox(api).catch((error) => {
      console.error(
        `Flush outbox Telegram gagal: ${error instanceof Error ? error.message : String(error)}`,
      );
    });
  }, options.flushIntervalMs ?? 5000);

  const loop = (async () => {
    while (!stopped) {
      try {
        await pollTelegramOnce(api, {
          pollTimeoutSeconds: options.pollTimeoutSeconds,
          deps: options.deps,
        });
        backoffMs = 1000;
      } catch (error) {
        if (stopped) break;
        const message = error instanceof Error ? error.message : String(error);
        if (error instanceof TelegramApiError && error.status === 401) {
          console.error(
            "Telegram menolak token bot (401). Worker Telegram berhenti; periksa TELEGRAM_BOT_TOKEN.",
          );
          break;
        }
        console.error(`Polling Telegram gagal, coba lagi: ${message}`);
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
        backoffMs = Math.min(backoffMs * 2, 30_000);
      }
    }
  })();

  return {
    stop: async () => {
      stopped = true;
      clearInterval(flushTimer);
      await loop.catch(() => undefined);
    },
  };
}
