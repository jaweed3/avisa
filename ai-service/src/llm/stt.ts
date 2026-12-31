export interface SttPort {
  transcribe(audio: Blob, filename: string): Promise<string>;
}

/**
 * STT Whisper (Groq). Sengaja punya kredensial & base URL sendiri:
 * provider chat (mis. opencode-go) belum tentu menyediakan endpoint audio.
 */
export function sttConfig() {
  const timeoutRaw = Number(process.env.LLM_TIMEOUT_MS ?? 60_000);
  return {
    baseUrl: (process.env.STT_BASE_URL?.trim() || "https://api.groq.com/openai/v1").replace(
      /\/$/,
      "",
    ),
    apiKey: process.env.STT_API_KEY?.trim() || process.env.GROQ_API_KEY?.trim() || "",
    model: process.env.STT_MODEL?.trim() || "whisper-large-v3-turbo",
    timeoutMs: Number.isFinite(timeoutRaw) && timeoutRaw > 0 ? timeoutRaw : 60_000,
  };
}

export function hasSttKey(): boolean {
  return sttConfig().apiKey.length > 0;
}

/** STT Groq Whisper. Tanpa API key error jelas, input ketik tetap fallback. */
export class GroqStt implements SttPort {
  async transcribe(audio: Blob, filename: string): Promise<string> {
    const cfg = sttConfig();
    if (!cfg.apiKey) {
      throw new Error(
        "STT belum aktif: STT_API_KEY / GROQ_API_KEY kosong. Pakai input ketik dulu.",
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
    if (!res.ok) throw new Error(`STT HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { text?: string };
    return data.text ?? "";
  }
}
