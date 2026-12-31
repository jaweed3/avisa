import { Check, Copy, Download, FileSpreadsheet, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { AgentTracePanel } from "../components/reports/AgentTracePanel";
import { DailyReportStats } from "../components/reports/DailyReportStats";
import { AlertBanner } from "../components/ui/AlertBanner";
import { PageHeader } from "../components/ui/PageHeader";
import { exportDailyReportCsv, exportDailyReportXlsx } from "../lib/exportReport";
import { formatKg, formatRupiah } from "../lib/format";
import { useBoardStore } from "../stores/board.store";

export function ReportsTracePage() {
  const { report, agentRuns, agentLog, loading, error, loadReportsAndTrace, clearError } =
    useBoardStore();
  const [selectedRunId, setSelectedRunId] = useState("");
  const [copied, setCopied] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);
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

  const handleDownloadExcel = async () => {
    if (!report || exportingXlsx) return;
    setExportingXlsx(true);
    setNotice(null);
    try {
      await exportDailyReportXlsx(report, agentRuns, agentLog);
      setNotice({
        tone: "success",
        message:
          "File Excel (.xlsx) 3 sheet berhasil diunduh (Ringkasan Harian, Batch Gagal, Jejak Agen AI).",
      });
    } catch {
      setNotice({ tone: "error", message: "Gagal membuat file Excel laporan harian." });
    } finally {
      setExportingXlsx(false);
    }
  };

  const handleDownloadCsv = () => {
    if (!report) return;
    exportDailyReportCsv(report);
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
              disabled={!report || exportingXlsx}
              onClick={() => void handleDownloadExcel()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50 sm:text-sm"
            >
              <FileSpreadsheet className="h-4 w-4" />
              {exportingXlsx ? "Menyiapkan..." : "Unduh Excel (.xlsx)"}
            </button>
            <button
              type="button"
              disabled={!report}
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 sm:text-sm"
            >
              <Download className="h-4 w-4" />
              CSV
            </button>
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
              {copied ? "Tersalin" : "Salin"}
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
