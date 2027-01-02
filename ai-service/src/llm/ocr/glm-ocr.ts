import { env, liveEnv, liveEnvNumber } from "../../config/env";
import { normalizeImageMime } from "../../http/image";
import { UpstreamError } from "../../shared/errors";
import type { OcrPort } from "./ports";

/**
 * Prompt mode Document Parsing GLM-OCR: mengeluarkan teks apa adanya
 * (bukan JSON schema Information Extraction). Teks hasilnya lalu masuk
 * parseIntake yang sudah punya fallback deterministik, jadi nota tulisan
 * tangan yang berantakan tidak membuat seluruh pipeline gagal.
 */
const OCR_PROMPT = "Text Recognition:";

const MAX_TOKENS = 2048;

export function glmOcrConfig() {
  return {
    baseUrl: (liveEnv("OCR_BASE_URL") ?? env.OCR_BASE_URL).replace(/\/$/, ""),
    model: liveEnv("OCR_MODEL") ?? env.OCR_MODEL,
    timeoutMs: liveEnvNumber("OCR_TIMEOUT_MS", env.OCR_TIMEOUT_MS),
  };
}

/** Buang pagar kode markdown (```json ... ```) yang kadang ikut keluar dari model. */
export function stripCodeFence(raw: string): string {
  const text = raw.trim();
  const match = /^```[\w-]*\n?([\s\S]*?)\n?```$/.exec(text);
  return (match?.[1] ?? text).trim();
}

function toDataUrl(image: Blob, mime: string): Promise<string> {
  return image.arrayBuffer().then((buffer) => {
    const base64 = Buffer.from(buffer).toString("base64");
    return `data:${mime};base64,${base64}`;
  });
}

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: string | null } }>;
}

/**
 * OCR lewat llama.cpp (`llama-server`) yang menjalankan GLM-OCR di GPU.
 * Server dipanggil lewat endpoint OpenAI-compatible /v1/chat/completions,
 * jadi tidak ada model yang dimuat di proses ai-service.
 */
export class GlmOcr implements OcrPort {
  async extractText(image: Blob, filename: string): Promise<string> {
    const cfg = glmOcrConfig();
    const mime = normalizeImageMime(image.type) || "image/jpeg";
    const dataUrl = await toDataUrl(image, mime);

    const res = await fetch(`${cfg.baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0,
        max_tokens: MAX_TOKENS,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: OCR_PROMPT },
              { type: "image_url", image_url: { url: dataUrl } },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(cfg.timeoutMs),
    });

    if (!res.ok) {
      throw new UpstreamError(
        `OCR HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`,
        "OCR_UPSTREAM_ERROR",
      );
    }

    const data = (await res.json()) as ChatCompletionResponse;
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== "string") {
      throw new UpstreamError(
        `OCR ${filename || "gambar"} tidak mengembalikan teks.`,
        "OCR_UPSTREAM_ERROR",
      );
    }
    return stripCodeFence(content);
  }
}
