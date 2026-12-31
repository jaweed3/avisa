/** Kontrak port STT: provider apa pun (lokal TinyASR / cloud Groq) punya bentuk sama. */
export interface SttPort {
  transcribe(audio: Blob, filename: string): Promise<string>;
}

export type SttProvider = "tinyasr" | "groq";

/** Ringkasan provider STT aktif untuk endpoint /health. */
export interface SttStatus {
  provider: SttProvider;
  model: string;
}
