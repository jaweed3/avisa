import { formatDateTimeWib, shortCode } from "../../lib/format";
import type { AgentLogData, AgentRunRecord } from "../../types/api";
import { EmptyState } from "../ui/EmptyState";
import { StatusBadge } from "../ui/StatusBadge";

interface AgentTracePanelProps {
  agentRuns: AgentRunRecord[];
  agentLog: AgentLogData | null;
  selectedRunId: string;
  onSelectRun: (runId: string) => void;
}

export function AgentTracePanel({
  agentRuns,
  agentLog,
  selectedRunId,
  onSelectRun,
}: AgentTracePanelProps) {
  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">Jejak Langkah Agen AI</h2>
        {agentRuns.length > 0 && (
          <select
            value={selectedRunId}
            onChange={(e) => onSelectRun(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700"
          >
            <option value="">Run Terbaru</option>
            {agentRuns.map((run) => (
              <option key={run.id} value={run.id}>
                {shortCode(run.id)} · {run.status} · {formatDateTimeWib(run.created_at)}
              </option>
            ))}
          </select>
        )}
      </div>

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
              Dibuat {formatDateTimeWib(agentLog.run.created_at)}
            </p>
            {agentLog.run.tasks.length > 0 && (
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
                    {formatDateTimeWib(entry.created_at)}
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
  );
}
