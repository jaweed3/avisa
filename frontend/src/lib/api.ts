import axios, { AxiosError, type AxiosAdapter, type AxiosResponse } from "axios";
import type { ApiEnvelope, ApiErrorBody } from "../types/api";

const baseURL = import.meta.env.VITE_API_BASE_URL ?? "";

/** Toggle mode mock JSON lewat env VITE_USE_MOCK=true|false. */
export const USE_MOCK = import.meta.env.VITE_USE_MOCK === "true";

let mockAdapterPromise: Promise<AxiosAdapter> | null = null;
const lazyMockAdapter: AxiosAdapter = async (config) => {
  if (!mockAdapterPromise) {
    mockAdapterPromise = import("../mocks/mockAdapter").then((mod) => mod.mockAdapter);
  }
  const adapter = await mockAdapterPromise;
  return adapter(config);
};

/** Satu instance Axios: otomatis memakai mock JSON bila VITE_USE_MOCK=true. */
export const api = axios.create({
  baseURL,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
  ...(USE_MOCK ? { adapter: lazyMockAdapter } : {}),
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
