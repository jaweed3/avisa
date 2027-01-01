/**
 * Klien Telegram Bot API minimal untuk adapter Avisa: long polling
 * getUpdates, sendMessage, dan unduh file voice note lewat getFile.
 * Token hanya dipakai membangun URL permintaan dan tidak pernah masuk
 * pesan error atau log.
 */

export interface TelegramUser {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  username?: string;
}

export interface TelegramChat {
  id: number;
  type: string;
}

export interface TelegramVoice {
  file_id: string;
  duration?: number;
  mime_type?: string;
  file_size?: number;
}

export interface TelegramAudio {
  file_id: string;
  duration?: number;
  mime_type?: string;
  file_size?: number;
}

export interface TelegramMessage {
  message_id: number;
  from?: TelegramUser;
  chat: TelegramChat;
  date?: number;
  text?: string;
  caption?: string;
  voice?: TelegramVoice;
  audio?: TelegramAudio;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
}

export interface TelegramBotApi {
  getUpdates(offset: number, timeoutSeconds: number): Promise<TelegramUpdate[]>;
  sendMessage(chatId: string, text: string): Promise<void>;
  /** Unduh file (voice note) jadi bytes + mime dari Bot API. */
  downloadFile(fileId: string): Promise<{ bytes: Uint8Array; filePath: string }>;
}

export class TelegramApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly errorCode?: number,
  ) {
    super(message);
    this.name = "TelegramApiError";
  }
}

type FetchImpl = typeof fetch;

interface BotApiResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
}

export function createTelegramBotApi(
  token: string,
  opts: { fetchImpl?: FetchImpl; baseUrl?: string } = {},
): TelegramBotApi {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const baseUrl = (opts.baseUrl ?? "https://api.telegram.org").replace(/\/+$/, "");

  async function call<T>(method: string, body: Record<string, unknown>): Promise<T> {
    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}/bot${token}/${method}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch (error) {
      throw new TelegramApiError(
        `Telegram ${method} gagal dihubungi: ${error instanceof Error ? error.message : String(error)}`,
        0,
      );
    }
    const payload = (await response.json().catch(() => null)) as BotApiResponse<T> | null;
    if (!response.ok || !payload?.ok || payload.result === undefined) {
      throw new TelegramApiError(
        `Telegram ${method} gagal (${response.status}): ${payload?.description ?? "respons tidak dikenal"}`,
        response.status,
        payload?.error_code,
      );
    }
    return payload.result;
  }

  return {
    getUpdates: (offset, timeoutSeconds) =>
      call<TelegramUpdate[]>("getUpdates", {
        offset,
        timeout: timeoutSeconds,
        allowed_updates: ["message"],
      }),
    sendMessage: async (chatId, text) => {
      await call("sendMessage", { chat_id: chatId, text });
    },
    downloadFile: async (fileId) => {
      const file = await call<{ file_path?: string }>("getFile", { file_id: fileId });
      if (!file.file_path) {
        throw new TelegramApiError("Telegram getFile tidak mengembalikan file_path.", 0);
      }
      const response = await fetchImpl(`${baseUrl}/file/bot${token}/${file.file_path}`);
      if (!response.ok) {
        throw new TelegramApiError(
          `Unduh file Telegram gagal (${response.status}).`,
          response.status,
        );
      }
      return {
        bytes: new Uint8Array(await response.arrayBuffer()),
        filePath: file.file_path,
      };
    },
  };
}
