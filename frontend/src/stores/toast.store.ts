import { create } from "zustand";

export type ToastTone = "success" | "error" | "warning" | "info";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  title?: string;
  /** Durasi tampil dalam milidetik. Isi 0 agar tidak tertutup otomatis. */
  durationMs?: number;
  action?: ToastAction;
}

export interface ToastItem {
  id: string;
  tone: ToastTone;
  message: string;
  title?: string;
  durationMs: number;
  action?: ToastAction;
}

const MAX_TOASTS = 4;

const DEFAULT_DURATION_MS: Record<ToastTone, number> = {
  success: 4000,
  info: 4000,
  warning: 5000,
  error: 6000,
};

let fallbackSeq = 0;

function nextToastId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  fallbackSeq += 1;
  return `toast-${Date.now()}-${fallbackSeq}`;
}

interface ToastState {
  toasts: ToastItem[];
  push: (tone: ToastTone, message: string, options?: ToastOptions) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: (tone, message, options) => {
    const id = nextToastId();
    const durationMs =
      options?.durationMs !== undefined
        ? Math.max(0, options.durationMs)
        : DEFAULT_DURATION_MS[tone];
    const item: ToastItem = {
      id,
      tone,
      message,
      title: options?.title,
      durationMs,
      action: options?.action,
    };
    set((state) => {
      const next = [...state.toasts, item];
      return { toasts: next.length > MAX_TOASTS ? next.slice(next.length - MAX_TOASTS) : next };
    });
    return id;
  },
  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
  clear: () => set({ toasts: [] }),
}));

export const toast = {
  success: (message: string, options?: ToastOptions) =>
    useToastStore.getState().push("success", message, options),
  error: (message: string, options?: ToastOptions) =>
    useToastStore.getState().push("error", message, options),
  warning: (message: string, options?: ToastOptions) =>
    useToastStore.getState().push("warning", message, options),
  info: (message: string, options?: ToastOptions) =>
    useToastStore.getState().push("info", message, options),
  dismiss: (id: string) => useToastStore.getState().dismiss(id),
};
