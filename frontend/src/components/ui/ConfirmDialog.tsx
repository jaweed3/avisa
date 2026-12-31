import { X } from "lucide-react";
import { useEffect, type ReactNode } from "react";

/** Warna aksen dialog konfirmasi (bahaya/uang/netral/dll). */
export type ConfirmTone = "amber" | "ocean" | "emerald" | "rose";

const TONE_STYLES: Record<ConfirmTone, { border: string; icon: string; confirm: string }> = {
  amber: {
    border: "border-amber-200",
    icon: "bg-amber-100 text-amber-700",
    confirm: "bg-amber-600 hover:bg-amber-700",
  },
  ocean: {
    border: "border-ocean-200",
    icon: "bg-ocean-100 text-ocean-700",
    confirm: "bg-ocean-600 hover:bg-ocean-700",
  },
  emerald: {
    border: "border-emerald-200",
    icon: "bg-emerald-100 text-emerald-700",
    confirm: "bg-emerald-600 hover:bg-emerald-700",
  },
  rose: {
    border: "border-rose-200",
    icon: "bg-rose-100 text-rose-700",
    confirm: "bg-rose-600 hover:bg-rose-700",
  },
};

export interface ConfirmDialogProps {
  ariaLabel: string;
  tone: ConfirmTone;
  size?: "md" | "lg";
  icon: ReactNode;
  title: ReactNode;
  busy: boolean;
  /** Label tombol konfirmasi saat tidak sibuk. */
  confirmLabel: ReactNode;
  /** Label saat sibuk (mis. "Memproses..."); default sama dengan `confirmLabel`. */
  busyLabel?: ReactNode;
  /** Nonaktifkan tombol konfirmasi selain karena `busy` (mis. centang ack belum dicentang). */
  confirmDisabled?: boolean;
  onClose: () => void;
  onConfirm: () => void;
  children: ReactNode;
}

/**
 * Kerangka dialog konfirmasi aksi manusia: overlay + panel + ikon + tombol tutup
 * + footer Batal/Ya. Isi dialog (ringkasan & peringatan) datang dari `children`.
 */
export function ConfirmDialog({
  ariaLabel,
  tone,
  size = "md",
  icon,
  title,
  busy,
  confirmLabel,
  busyLabel,
  confirmDisabled = false,
  onClose,
  onConfirm,
  children,
}: ConfirmDialogProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const styles = TONE_STYLES[tone];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ocean-900/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
    >
      <button
        type="button"
        aria-label="Tutup dialog"
        className="fixed inset-0 cursor-default"
        onClick={onClose}
      />
      <div
        className={`relative z-10 w-full ${size === "lg" ? "max-w-lg" : "max-w-md"} overflow-hidden rounded-3xl border bg-white p-6 shadow-2xl ${styles.border}`}
      >
        <div className="flex items-start justify-between gap-3">
          <span className={`flex h-10 w-10 items-center justify-center rounded-2xl ${styles.icon}`}>
            {icon}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <h2 className="mt-4 font-display text-lg font-bold text-ocean-900">{title}</h2>
        {children}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy || confirmDisabled}
            onClick={onConfirm}
            className={`rounded-xl px-4 py-2 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-50 ${styles.confirm}`}
          >
            {busy && busyLabel ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
