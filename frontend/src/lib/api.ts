import axios, { AxiosError, type AxiosResponse } from "axios";
import type { ApiEnvelope, ApiErrorBody } from "../types/api";

const baseURL = import.meta.env.VITE_API_BASE_URL ?? "";

/** Satu instance Axios dengan cookie session Better Auth ikut terkirim. */
export const api = axios.create({
  baseURL,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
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
