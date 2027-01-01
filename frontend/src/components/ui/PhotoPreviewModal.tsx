import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useState } from "react";
import { resolveMediaUrl } from "../../lib/api";

interface PhotoPreviewModalProps {
  photos: string[];
  initialIndex?: number;
  title: string;
  subtitle?: string;
  note?: string;
  onClose: () => void;
}

export function PhotoPreviewModal({
  photos,
  initialIndex = 0,
  title,
  subtitle,
  note,
  onClose,
}: PhotoPreviewModalProps) {
  const [index, setIndex] = useState(initialIndex);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" && photos.length > 1) {
        setIndex((i) => (i + 1) % photos.length);
      }
      if (e.key === "ArrowLeft" && photos.length > 1) {
        setIndex((i) => (i - 1 + photos.length) % photos.length);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, photos.length]);

  const current = photos[index] ?? photos[0];
  if (!current) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ocean-900/80 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Foto ${title}`}
    >
      <button
        type="button"
        aria-label="Tutup pratinjau foto"
        className="fixed inset-0 cursor-default"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-2xl overflow-hidden rounded-2xl border border-white/15 bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="min-w-0">
            <p className="truncate font-display text-base font-bold capitalize text-ocean-900">
              {title}
            </p>
            {subtitle && <p className="truncate text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative bg-ocean-900">
          <img
            src={resolveMediaUrl(current)}
            alt={`${title} (${index + 1})`}
            className="max-h-[60vh] w-full object-contain"
          />
          {photos.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Foto sebelumnya"
                onClick={() => setIndex((i) => (i - 1 + photos.length) % photos.length)}
                className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-ocean-900/70 p-2 text-white backdrop-blur-xs transition hover:bg-ocean-900"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                aria-label="Foto berikutnya"
                onClick={() => setIndex((i) => (i + 1) % photos.length)}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-ocean-900/70 p-2 text-white backdrop-blur-xs transition hover:bg-ocean-900"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
              <span className="absolute bottom-3 right-3 rounded-full bg-ocean-900/75 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                {index + 1} / {photos.length}
              </span>
            </>
          )}
        </div>

        {note && (
          <div className="border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs text-slate-700">
            <span className="font-semibold text-ocean-900">Catatan kondisi fisik:</span> {note}
          </div>
        )}
      </div>
    </div>
  );
}
