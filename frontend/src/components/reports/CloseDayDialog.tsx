import { CalendarCheck, X } from "lucide-react";
import { useEffect } from "react";
import { formatRupiah } from "../../lib/format";
import type { DailyReport } from "../../types/api";

interface CloseDayDialogProps {
  report: DailyReport;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function CloseDayDialog({ report, busy, onClose, onConfirm }: CloseDayDialogProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ocean-900/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Konfirmasi Tutup Hari"
    >
      <button
        type="button"
        aria-label="Tutup dialog"
        className="fixed inset-0 cursor-default"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-ocean-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-ocean-100 text-ocean-700">
            <CalendarCheck className="h-5 w-5" />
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

        <h2 className="mt-4 font-display text-lg font-bold text-ocean-900">
          Tutup hari operasional {report.report_date}?
        </h2>
        <p className="mt-1.5 text-sm text-slate-600">
          Laporan hari ini akan dibekukan dengan angka terakhir:{" "}
          <strong className="text-slate-900">{report.batches} batch</strong> tercatat dan sisa
          piutang{" "}
          <strong className="text-slate-900">
            {formatRupiah(report.total_outstanding_receivable ?? report.outstanding_receivable)}
          </strong>
          .
        </p>

        <ul className="mt-4 space-y-1.5 rounded-2xl border border-ocean-200 bg-ocean-50 p-3.5 text-xs text-ocean-900">
          <li>• Penutupan hari hanya bisa dilakukan sekali; penutupan kedua ditolak server.</li>
          <li>• Laporan yang sudah ditutup menjadi arsip beku, bukan angka live lagi.</li>
          <li>• Keputusan ini dicatat sebagai aksi manusia (bukan agen LLM).</li>
        </ul>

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
            disabled={busy}
            onClick={onConfirm}
            className="rounded-xl bg-ocean-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-ocean-700 disabled:opacity-60"
          >
            {busy ? "Menutup..." : "Ya, Tutup Hari"}
          </button>
        </div>
      </div>
    </div>
  );
}
