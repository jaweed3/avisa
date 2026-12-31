import { Check, Copy, Download, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { AgentTracePanel } from "../components/reports/AgentTracePanel";
import { DailyReportStats } from "../components/reports/DailyReportStats";
import { AlertBanner } from "../components/ui/AlertBanner";
import { PageHeader } from "../components/ui/PageHeader";
import { formatKg, formatRupiah } from "../lib/format";
import { useBoardStore } from "../stores/board.store";

export function ReportsTracePage() {
  const { report, agentRuns, agentLog, loading, error, loadReportsAndTrace, clearError } =
    useBoardStore();
  const [selectedRunId, setSelectedRunId] = useState("");
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    void loadReportsAndTrace(selectedRunId || undefined);
  }, [loadReportsAndTrace, selectedRunId]);

  const handleCopySummary = async () => {
    if (!report) return;
    const text = [
      `Laporan Harian Avisa (${new Date().toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" })})`,
      `• Batch tercatat: ${report.batches} (${formatKg(report.total_kg)})`,
      `• Terkunci / terjual: ${formatKg(report.dealt_kg)} (${report.absorption_rate_pct}% stok aktif)`,
      `• Belum dialokasikan: ${formatKg(report.unallocated_kg)}`,
      `• Nilai transaksi aktif: ${formatRupiah(report.total_value)} (${report.deals} transaksi)`,
      `• Sisa piutang: ${formatRupiah(report.outstanding_receivable)}`,
      `• Selisih vs tengkulak: ${report.avg_diff_vs_tengkulak >= 0 ? "+" : ""}${formatRupiah(report.avg_diff_vs_tengkulak)}/kg`,
      `• Offer tanpa approval: ${report.unapproved_offers_sent}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setNotice({ tone: "success", message: "Ringkasan laporan berhasil disalin ke clipboard." });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setNotice({ tone: "error", message: "Gagal menyalin ringkasan di browser ini." });
    }
  };

  const handleDownloadCsv = () => {
    if (!report) return;
    const rows = [
      ["Metrik", "Nilai"],
      ["Batch tercatat", String(report.batches)],
      ["Total kg", String(report.total_kg)],
      ["Dealt kg", String(report.dealt_kg)],
      ["Belum dialokasikan (kg)", String(report.unallocated_kg)],
      ["Absorption rate (%)", String(report.absorption_rate_pct)],
      ["Nilai transaksi (Rp)", String(report.total_value)],
      ["Sisa piutang (Rp)", String(report.outstanding_receivable)],
      ["Jumlah transaksi aktif", String(report.deals)],
      ["Offer ditolak", String(report.rejected_offers)],
      ["Offer kedaluwarsa", String(report.expired_offers)],
      ["Rata-rata kecepatan alokasi (mnt)", String(report.allocation_speed_minutes)],
      ["Avg diff vs kemarin (Rp/kg)", String(report.avg_diff_vs_yesterday)],
      ["Avg diff vs tengkulak (Rp/kg)", String(report.avg_diff_vs_tengkulak)],
      ["Offer tanpa approval", String(report.unapproved_offers_sent)],
    ];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `avisa-laporan-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice({ tone: "success", message: "File CSV laporan harian berhasil diunduh." });
  };

  return (
    <div>
      <PageHeader
        title="Laporan Harian & Jejak Agen AI"
        description="Ringkasan performa alokasi live, indikator dampak Proposal §F, dan audit pemanggilan tool agen."
        actions={
          <>
            <button
              type="button"
              disabled={!report}
              onClick={() => void handleCopySummary()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-ocean-200 bg-ocean-50 px-3 py-2 text-xs font-semibold text-ocean-800 transition hover:bg-ocean-100 disabled:opacity-50 sm:text-sm"
            >
              {copied ? (
                <Check className="h-4 w-4 text-emerald-600" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              {copied ? "Tersalin" : "Salin Ringkasan"}
            </button>
            <button
              type="button"
              disabled={!report}
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 sm:text-sm"
            >
              <Download className="h-4 w-4" />
              Unduh CSV
            </button>
            <button
              type="button"
              onClick={() => void loadReportsAndTrace(selectedRunId || undefined)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 sm:text-sm"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Muat ulang
            </button>
          </>
        }
      />

      {error && <AlertBanner tone="error" message={error} onClose={clearError} />}
      {notice && (
        <AlertBanner tone={notice.tone} message={notice.message} onClose={() => setNotice(null)} />
      )}
      {report && <DailyReportStats report={report} />}

      <AgentTracePanel
        agentRuns={agentRuns}
        agentLog={agentLog}
        selectedRunId={selectedRunId}
        onSelectRun={setSelectedRunId}
      />
    </div>
  );
}
