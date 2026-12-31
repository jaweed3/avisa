import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useToastStore, type ToastItem, type ToastTone } from "../../stores/toast.store";

const TONE_STYLES: Record<
  ToastTone,
  {
    border: string;
    accent: string;
    iconWrap: string;
    iconColor: string;
    titleColor: string;
    bar: string;
    defaultTitle: string;
  }
> = {
  success: {
    border: "border-emerald-200/90",
    accent: "bg-emerald-500",
    iconWrap: "bg-emerald-50",
    iconColor: "text-emerald-600",
    titleColor: "text-emerald-950",
    bar: "bg-emerald-500/80",
    defaultTitle: "Berhasil",
  },
  error: {
    border: "border-rose-200/90",
    accent: "bg-rose-500",
    iconWrap: "bg-rose-50",
    iconColor: "text-rose-600",
    titleColor: "text-rose-950",
    bar: "bg-rose-500/80",
    defaultTitle: "Terjadi Kendala",
  },
  warning: {
    border: "border-amber-200/90",
    accent: "bg-amber-500",
    iconWrap: "bg-amber-50",
    iconColor: "text-amber-600",
    titleColor: "text-amber-950",
    bar: "bg-amber-500/80",
    defaultTitle: "Perhatian",
  },
  info: {
    border: "border-ocean-200/90",
    accent: "bg-ocean-bright",
    iconWrap: "bg-ocean-50",
    iconColor: "text-ocean-bright",
    titleColor: "text-ocean-900",
    bar: "bg-ocean-bright/80",
    defaultTitle: "Informasi",
  },
};

function ToastIcon({ tone, className }: { tone: ToastTone; className?: string }) {
  if (tone === "success") return <CheckCircle2 className={className} />;
  if (tone === "error") return <AlertCircle className={className} />;
  if (tone === "warning") return <AlertTriangle className={className} />;
  return <Info className={className} />;
}

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: (id: string) => void }) {
  const style = TONE_STYLES[item.tone];
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(item.durationMs);
  const startedAtRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (item.durationMs <= 0) return;
    if (paused) {
      if (startedAtRef.current !== null) {
        remainingRef.current = Math.max(
          0,
          remainingRef.current - (Date.now() - startedAtRef.current),
        );
        startedAtRef.current = null;
      }
      clearTimer();
      return;
    }
    if (remainingRef.current <= 0) {
      onDismiss(item.id);
      return;
    }
    startedAtRef.current = Date.now();
    timerRef.current = window.setTimeout(() => {
      onDismiss(item.id);
    }, remainingRef.current);
    return clearTimer;
  }, [item.id, item.durationMs, paused, onDismiss, clearTimer]);

  const handleAction = () => {
    item.action?.onClick();
    onDismiss(item.id);
  };

  return (
    <div
      role={item.tone === "error" ? "alert" : "status"}
      aria-live={item.tone === "error" ? "assertive" : "polite"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`avisa-toast-in pointer-events-auto relative overflow-hidden rounded-2xl border bg-white/95 shadow-lg shadow-ocean-900/10 backdrop-blur-md ${style.border}`}
    >
      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${style.accent}`} />

      <div className="flex items-start gap-3 py-3 pl-4 pr-3">
        <div
          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${style.iconWrap}`}
        >
          <ToastIcon tone={item.tone} className={`h-4 w-4 ${style.iconColor}`} />
        </div>

        <div className="min-w-0 flex-1">
          <p className={`text-xs font-bold leading-snug ${style.titleColor}`}>
            {item.title ?? style.defaultTitle}
          </p>
          <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-700">
            {item.message}
          </p>
          {item.action && (
            <button
              type="button"
              onClick={handleAction}
              className="mt-2 inline-flex items-center rounded-lg border border-ocean-200 bg-ocean-50 px-2.5 py-1 text-[11px] font-semibold text-ocean-800 transition-colors hover:bg-ocean-100"
            >
              {item.action.label}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => onDismiss(item.id)}
          aria-label="Tutup notifikasi"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {item.durationMs > 0 && (
        <div className="h-[3px] w-full bg-slate-100">
          <div
            className={`avisa-toast-progress h-full w-full ${style.bar}`}
            style={{
              animationDuration: `${item.durationMs}ms`,
              animationPlayState: paused ? "paused" : "running",
            }}
          />
        </div>
      )}
    </div>
  );
}

export function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-label="Notifikasi"
      className="pointer-events-none fixed right-4 top-4 z-[90] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5"
    >
      {toasts.map((item) => (
        <ToastCard key={item.id} item={item} onDismiss={dismiss} />
      ))}
    </div>
  );
}
