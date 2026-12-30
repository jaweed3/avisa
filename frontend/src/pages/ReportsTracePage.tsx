import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { AgentTracePanel } from "../components/reports/AgentTracePanel";
import { DailyReportStats } from "../components/reports/DailyReportStats";
import { AlertBanner } from "../components/ui/AlertBanner";
import { PageHeader } from "../components/ui/PageHeader";
import { useBoardStore } from "../stores/board.store";

export function ReportsTracePage() {
  const { report, agentRuns, agentLog, loading, error, loadReportsAndTrace, clearError } =
    useBoardStore();
  const [selectedRunId, setSelectedRunId] = useState("");

  useEffect(() => {
    void loadReportsAndTrace(selectedRunId || undefined);
  }, [loadReportsAndTrace, selectedRunId]);

  return (
    <div>
      <PageHeader
        title="Laporan Harian & Jejak Agen AI"
        description="Ringkasan performa alokasi, indikator dampak Proposal §F, dan audit pemanggilan tool agen."
        actions={
          <button
            type="button"
            onClick={() => void loadReportsAndTrace(selectedRunId || undefined)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Muat ulang
          </button>
        }
      />

      {error && <AlertBanner tone="error" message={error} onClose={clearError} />}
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
