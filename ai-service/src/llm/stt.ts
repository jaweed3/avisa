import { env, liveEnv, liveEnvNumber } from "../config/env";
import { UpstreamError } from "../shared/errors";

export interface SttPort {
  transcribe(audio: Blob, filename: string): Promise<string>;
}

/**
 * STT Whisper (Groq). Sengaja punya kredensial & base URL sendiri:
 * provider chat (mis. opencode-go) belum tentu menyediakan endpoint audio.
 */
export function sttConfig() {
  return {
    baseUrl: (liveEnv("STT_BASE_URL") ?? env.STT_BASE_URL).replace(/\/$/, ""),
    apiKey: liveEnv("STT_API_KEY") ?? liveEnv("GROQ_API_KEY") ?? "",
    model: liveEnv("STT_MODEL") ?? env.STT_MODEL,
    timeoutMs: liveEnvNumber("LLM_TIMEOUT_MS", env.LLM_TIMEOUT_MS),
  };
}
/** STT Groq Whisper. Tanpa API key error jelas, input ketik tetap fallback. */
export class GroqStt implements SttPort {
  async transcribe(audio: Blob, filename: string): Promise<string> {
    const cfg = sttConfig();
    if (!cfg.apiKey) {
      throw new UpstreamError(
        "STT belum aktif: STT_API_KEY / GROQ_API_KEY kosong. Pakai input ketik dulu.",
        "STT_UPSTREAM_ERROR",
      );
    }
    const form = new FormData();
    form.append("file", audio, filename);
    form.append("model", cfg.model);
    form.append("language", "id");
    const res = await fetch(`${cfg.baseUrl}/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      body: form,
      signal: AbortSignal.timeout(cfg.timeoutMs),
    });
    if (!res.ok) {
      throw new UpstreamError(
        `STT HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`,
        "STT_UPSTREAM_ERROR",
      );
    }
    const data = (await res.json()) as { text?: string };
    return data.text ?? "";
  }
}
