import { CalendarCheck } from "lucide-react";
import { formatRupiah } from "../../lib/format";
import type { DailyReport } from "../../types/api";
import { ConfirmDialog } from "../ui/ConfirmDialog";

interface CloseDayDialogProps {
  report: DailyReport;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function CloseDayDialog({ report, busy, onClose, onConfirm }: CloseDayDialogProps) {
  return (
    <ConfirmDialog
      ariaLabel="Konfirmasi Tutup Hari"
      tone="ocean"
      icon={<CalendarCheck className="h-5 w-5" />}
      title={`Tutup hari operasional ${report.report_date}?`}
      busy={busy}
      busyLabel="Menutup..."
      confirmLabel="Ya, Tutup Hari"
      onClose={onClose}
      onConfirm={onConfirm}
    >
      <p className="mt-1.5 text-sm text-slate-600">
        Laporan hari ini akan dibekukan dengan angka terakhir:{" "}
        <strong className="text-slate-900">{report.batches} batch</strong> tercatat dan sisa piutang{" "}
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
    </ConfirmDialog>
  );
}
