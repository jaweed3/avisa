/** Kontrak port OCR: gambar nota masuk, teks mentah keluar (siap di-parse intake). */
export interface OcrPort {
  extractText(image: Blob, filename: string): Promise<string>;
}

export type OcrProvider = "glm-ocr";

/** Ringkasan provider OCR aktif untuk endpoint /health. */
export interface OcrStatus {
  provider: OcrProvider;
  model: string;
}
