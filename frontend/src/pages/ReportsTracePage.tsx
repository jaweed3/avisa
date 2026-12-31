import { CalendarCheck, Check, Copy, Download, Play, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { AgentTracePanel } from "../components/reports/AgentTracePanel";
import { CloseDayDialog } from "../components/reports/CloseDayDialog";
import { DailyReportStats } from "../components/reports/DailyReportStats";
import { AlertBanner } from "../components/ui/AlertBanner";
import { PageHeader } from "../components/ui/PageHeader";
import { extractApiError } from "../lib/api";
import { formatDateTimeWib, formatKg, formatRupiah } from "../lib/format";
import { useBoardStore } from "../stores/board.store";

export function ReportsTracePage() {
  const {
    report,
    agentRuns,
    agentLog,
    loading,
    error,
    loadReportsAndTrace,
    closeDay,
    runAgent,
    clearError,
  } = useBoardStore();
  const [selectedRunId, setSelectedRunId] = useState("");
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [closeDialogOpen, setCloseDialogOpen] = useState(false);
  const [closingDay, setClosingDay] = useState(false);
  const [goal, setGoal] = useState("");
  const [runningAgent, setRunningAgent] = useState(false);

  useEffect(() => {
    void loadReportsAndTrace(selectedRunId || undefined);
  }, [loadReportsAndTrace, selectedRunId]);

  const totalPiutang = report?.total_outstanding_receivable ?? report?.outstanding_receivable ?? 0;

  const handleCopySummary = async () => {
    if (!report) return;
    const text = [
      `Laporan Harian Avisa (${report.report_date})`,
      `• Status hari: ${report.closed ? `ditutup ${report.closed_at ? formatDateTimeWib(report.closed_at) : ""}` : "masih terbuka"}`,
      `• Batch tercatat: ${report.batches} (${formatKg(report.total_kg)})`,
      `• Terkunci / terjual: ${formatKg(report.dealt_kg)} (${report.absorption_rate_pct}% stok aktif)`,
      `• Belum dialokasikan: ${formatKg(report.unallocated_kg)}`,
      `• Nilai transaksi aktif: ${formatRupiah(report.total_value)} (${report.deals} transaksi)`,
      `• Sisa piutang hari ini: ${formatRupiah(report.outstanding_receivable)}`,
      `• Total piutang terbuka: ${formatRupiah(totalPiutang)}`,
      `• Selisih vs tengkulak: ${report.avg_diff_vs_tengkulak >= 0 ? "+" : ""}${formatRupiah(report.avg_diff_vs_tengkulak)}/kg`,
      `• Offer tanpa approval: ${report.unapproved_offers_sent}`,
      `• Alokasi auto-approve: ${report.auto_approved_allocations ?? 0}`,
      `• Batch gagal: ${report.failed_batch_count ?? 0}`,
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
      ["Tanggal operasional", report.report_date],
      ["Status hari", report.closed ? "ditutup" : "terbuka"],
      ["Ditutup pada", report.closed_at ?? "-"],
      ["Batch tercatat", String(report.batches)],
      ["Total kg", String(report.total_kg)],
      ["Dealt kg", String(report.dealt_kg)],
      ["Belum dialokasikan (kg)", String(report.unallocated_kg)],
      ["Absorption rate (%)", String(report.absorption_rate_pct)],
      ["Nilai transaksi (Rp)", String(report.total_value)],
      ["Sisa piutang hari ini (Rp)", String(report.outstanding_receivable)],
      ["Total piutang terbuka (Rp)", String(totalPiutang)],
      ["Jumlah transaksi aktif", String(report.deals)],
      ["Offer ditolak", String(report.rejected_offers)],
      ["Offer kedaluwarsa", String(report.expired_offers)],
      ["Rata-rata kecepatan alokasi (mnt)", String(report.allocation_speed_minutes)],
      ["Avg diff vs kemarin (Rp/kg)", String(report.avg_diff_vs_yesterday)],
      ["Avg diff vs tengkulak (Rp/kg)", String(report.avg_diff_vs_tengkulak)],
      ["Offer tanpa approval", String(report.unapproved_offers_sent)],
      ["Alokasi auto-approve", String(report.auto_approved_allocations ?? 0)],
      ["Batch gagal", String(report.failed_batch_count ?? 0)],
    ];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `avisa-laporan-${report.report_date}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice({ tone: "success", message: "File CSV laporan harian berhasil diunduh." });
  };

  const handleCloseDay = async () => {
    setClosingDay(true);
    setNotice(null);
    try {
      const message = await closeDay();
      setCloseDialogOpen(false);
      setNotice({ tone: "success", message });
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setClosingDay(false);
    }
  };

  const handleRunAgent = async () => {
    const trimmed = goal.trim();
    if (!trimmed) return;
    setRunningAgent(true);
    setNotice(null);
    try {
      const runId = await runAgent(trimmed);
      setSelectedRunId(runId);
      setGoal("");
      setNotice({
        tone: "success",
        message: "Agen selesai dijalankan; jejak langkahnya tampil di bawah.",
      });
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setRunningAgent(false);
    }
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
              disabled={!report || report.closed || loading}
              onClick={() => setCloseDialogOpen(true)}
              title={
                report?.closed
                  ? "Hari operasional ini sudah ditutup."
                  : "Bekukan laporan hari operasional ini."
              }
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-ocean-300 bg-ocean-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-ocean-700 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 sm:text-sm"
            >
              <CalendarCheck className="h-4 w-4" />
              {report?.closed ? "Hari Ditutup" : "Tutup Hari"}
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

      {report?.closed && (
        <div className="mb-4 rounded-2xl border border-ocean-200 bg-ocean-50 px-4 py-3 text-sm text-ocean-900">
          <strong className="font-semibold">Hari operasional ditutup</strong>
          {report.closed_at ? ` pada ${formatDateTimeWib(report.closed_at)}` : ""}. Laporan di bawah
          adalah arsip beku; angka live tidak lagi berubah.
        </div>
      )}

      {report && <DailyReportStats report={report} />}

      <section className="mt-8 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
        <h2 className="font-display text-base font-bold text-ocean-900">Jalankan Agen AI</h2>
        <p className="mt-1 text-xs text-slate-500">
          Agen menyusun langkah dari goal lalu memanggil tool backend yang diizinkan. Keputusan
          uang, approval, dan pembatalan tetap milik manusia.
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !runningAgent && goal.trim()) void handleRunAgent();
            }}
            maxLength={2000}
            placeholder="mis. Cek stok hari ini dan ringkas piutang yang menunggak"
            aria-label="Goal untuk agen AI"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
          />
          <button
            type="button"
            disabled={runningAgent || !goal.trim()}
            onClick={() => void handleRunAgent()}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-ocean-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-ocean-700 disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {runningAgent ? "Agen berjalan..." : "Jalankan Agen"}
          </button>
        </div>
      </section>

      <AgentTracePanel
        agentRuns={agentRuns}
        agentLog={agentLog}
        selectedRunId={selectedRunId}
        onSelectRun={setSelectedRunId}
      />

      {closeDialogOpen && report && (
        <CloseDayDialog
          report={report}
          busy={closingDay}
          onClose={() => setCloseDialogOpen(false)}
          onConfirm={() => void handleCloseDay()}
        />
      )}
    </div>
  );
}
