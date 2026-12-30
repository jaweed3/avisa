import { RefreshCw } from "lucide-react";
import { useEffect } from "react";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { StatCard } from "../components/ui/StatCard";
import { StatusBadge } from "../components/ui/StatusBadge";
import { formatDateTimeWib, formatKg, formatRupiah } from "../lib/format";
import { useBoardStore } from "../stores/board.store";

export function ReportsTracePage() {
  const { report, agentLog, loading, error, loadReportsAndTrace, clearError } = useBoardStore();

  useEffect(() => {
    void loadReportsAndTrace();
  }, [loadReportsAndTrace]);

  return (
    <div>
      <PageHeader
        title="Laporan Harian & Jejak Agen AI"
        description="Ringkasan performa alokasi hari ini beserta audit pemanggilan tool oleh agen."
        actions={
          <button
            type="button"
            onClick={() => void loadReportsAndTrace()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Muat ulang
          </button>
        }
      />

      {error && <AlertBanner tone="error" message={error} onClose={clearError} />}

      {report && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Total Stok / Terkunci"
            value={formatKg(report.dealtKg)}
            hint={`dari ${formatKg(report.totalKg)} (${report.batches} batch)`}
            tone="accent"
          />
          <StatCard
            label="Nilai Transaksi"
            value={formatRupiah(report.totalValue)}
            hint={`${report.deals} transaksi`}
          />
          <StatCard
            label="Sisa Piutang"
            value={formatRupiah(report.outstandingReceivable)}
            hint={`Belum teralokasi: ${formatKg(report.unallocatedKg)}`}
            tone={report.outstandingReceivable > 0 ? "warning" : "default"}
          />
          <StatCard
            label="Ditolak / Kedaluwarsa"
            value={`${report.rejectedOffers} / ${report.expiredOffers}`}
            hint="Penawaran yang memicu alih stok"
          />
        </div>
      )}

      <section className="mt-8">
        <h2 className="mb-3 text-base font-semibold text-slate-900">Jejak Langkah Agen Terbaru</h2>
        {!agentLog?.run ? (
          <EmptyState
            title="Belum ada log run agen"
            description="Jejak goal, tugas, pemikiran, dan pemanggilan tool akan tampil di sini setelah agen dijalankan."
          />
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">{agentLog.run.goal}</p>
                <StatusBadge value={agentLog.run.status} />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Dibuat {formatDateTimeWib(agentLog.run.createdAt)}
              </p>
              {agentLog.run.tasks && agentLog.run.tasks.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {agentLog.run.tasks.map((task, idx) => (
                    <div
                      key={`${task.tool}-${idx}`}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs"
                    >
                      <span className="font-medium text-slate-800">{task.label}</span>
                      <StatusBadge value={task.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              {agentLog.trace.map((entry) => (
                <div key={entry.id} className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                        Langkah {entry.step}
                      </span>
                      <span className="font-mono text-sm font-medium text-ocean-800">
                        {entry.tool}
                      </span>
                    </div>
                    <span className="text-xs text-slate-500">
                      {formatDateTimeWib(entry.createdAt)}
                    </span>
                  </div>
                  {entry.thinking && (
                    <p className="mt-2 text-xs italic text-slate-600">{entry.thinking}</p>
                  )}
                  <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-50 p-3 text-xs text-slate-800">
                    {entry.output}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
