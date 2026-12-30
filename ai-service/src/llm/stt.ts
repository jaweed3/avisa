import { hasLlmKey, llmConfig } from "./client";

export interface SttPort {
  transcribe(audio: Blob, filename: string): Promise<string>;
}

/** STT Groq Whisper. Tanpa API key error jelas, input ketik tetap fallback. */
export class GroqStt implements SttPort {
  async transcribe(audio: Blob, filename: string): Promise<string> {
    const cfg = llmConfig();
    if (!hasLlmKey()) {
      throw new Error("STT belum aktif: LLM_API_KEY kosong. Pakai input ketik dulu.");
    }
    const form = new FormData();
    form.append("file", audio, filename);
    form.append("model", cfg.sttModel);
    form.append("language", "id");
    const res = await fetch(`${cfg.baseUrl}/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      body: form,
    });
    if (!res.ok) throw new Error(`STT HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { text?: string };
    return data.text ?? "";
  }
}
