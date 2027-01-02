import axios, { AxiosError, type AxiosAdapter, type AxiosResponse } from "axios";
import type { ApiEnvelope, ApiErrorBody } from "../types/api";
import { USE_MOCK } from "./env";

export { USE_MOCK };

const baseURL = import.meta.env.VITE_API_BASE_URL ?? "";

export function resolveMediaUrl(url: string): string {
  if (!url || !baseURL) return url;
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  return `${baseURL.replace(/\/+$/, "")}${url.startsWith("/") ? "" : "/"}${url}`;
}

const ALLOWED_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(new Error("Gagal membaca file foto."));
    reader.readAsDataURL(file);
  });
}

/**
 * Unggah foto batch melalui proxy backend private S3 (POST /api/batches/photos).
 * Di mode mock (VITE_USE_MOCK=true), tetap memakai data URL agar demo UI berjalan tanpa S3.
 */
export async function uploadBatchPhoto(file: File): Promise<string> {
  if (!ALLOWED_PHOTO_TYPES.has(file.type)) {
    throw new Error("Format foto harus JPG, PNG, atau WebP.");
  }
  if (file.size === 0 || file.size > MAX_PHOTO_BYTES) {
    throw new Error("Ukuran foto maksimal 5 MB.");
  }
  if (USE_MOCK) {
    return readFileAsDataUrl(file);
  }
  const formData = new FormData();
  formData.append("file", file);
  const res = await api.post<ApiEnvelope<{ key: string; url: string }>>(
    "/api/batches/photos",
    formData,
    { headers: { "Content-Type": "multipart/form-data" } },
  );
  return unwrap(res).url;
}

const mockAdapter: AxiosAdapter | undefined =
  import.meta.env.VITE_USE_MOCK === "true"
    ? (() => {
        let promise: Promise<AxiosAdapter> | null = null;
        return async (config) => {
          if (!promise) {
            promise = import("../mocks/mockAdapter").then((mod) => mod.mockAdapter);
          }
          return (await promise)(config);
        };
      })()
    : undefined;

/** Satu instance Axios: otomatis memakai mock JSON bila VITE_USE_MOCK=true. */
export const api = axios.create({
  baseURL,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
  ...(mockAdapter ? { adapter: mockAdapter } : {}),
});

export function unwrap<T>(response: AxiosResponse<ApiEnvelope<T>>): T {
  return response.data.data;
}

export function extractApiError(error: unknown): string {
  if (error instanceof AxiosError) {
    const data = error.response?.data as Partial<ApiErrorBody & { error?: string }> | undefined;
    if (data?.message) return data.message;
    if (data?.error) return data.error;
    return error.message;
  }
  return error instanceof Error ? error.message : "Terjadi kesalahan yang tidak diketahui.";
}
