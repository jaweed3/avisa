import { env, liveEnv } from "../../config/env";
import { GlmOcr } from "./glm-ocr";
import type { OcrPort, OcrProvider, OcrStatus } from "./ports";

export type { OcrPort, OcrProvider, OcrStatus } from "./ports";
export { GlmOcr, glmOcrConfig, stripCodeFence } from "./glm-ocr";

/** Provider OCR aktif. Saat ini hanya GLM-OCR lewat llama.cpp lokal. */
export function ocrProvider(): OcrProvider {
  return "glm-ocr";
}

let glmOcr: GlmOcr | null = null;

/** Ambil implementasi OcrPort aktif; GlmOcr tidak menyimpan state model di proses. */
export function createOcr(): OcrPort {
  glmOcr ??= new GlmOcr();
  return glmOcr;
}

/** Ringkasan provider + model OCR untuk endpoint /health. */
export function ocrStatus(): OcrStatus {
  return { provider: ocrProvider(), model: liveEnv("OCR_MODEL") ?? env.OCR_MODEL };
}
