import { ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import { formatDateTimeWib, shortCode } from "../../lib/format";
import type { AgentLogData, AgentRunRecord } from "../../types/api";
import { EmptyState } from "../ui/EmptyState";
import { StatusBadge } from "../ui/StatusBadge";

interface AgentTracePanelProps {
  agentRuns: AgentRunRecord[];
  agentLog: AgentLogData | null;
  agentAnswer: string | null;
  selectedRunId: string;
  onSelectRun: (runId: string) => void;
}

/** Label jenis langkah jejak agen supaya terbedakan dari langkah tool biasa. */
const STEP_KIND_LABELS: Record<string, string> = {
  tool: "tool",
  guardrail: "guardrail",
  final: "final",
};

export function AgentTracePanel({
  agentRuns,
  agentLog,
  agentAnswer,
  selectedRunId,
  onSelectRun,
}: AgentTracePanelProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Jawaban akhir tersimpan sebagai langkah trace ber-kind "final"; pakai itu dulu supaya
  // run lama tetap menampilkan jawabannya, lalu jatuh ke jawaban run terakhir di store.
  const traceFinal =
    [...(agentLog?.trace ?? [])].reverse().find((entry) => entry.kind === "final")?.output ?? null;
  const finalAnswer = traceFinal ?? agentAnswer;

  const toggleInput = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-base font-bold text-ocean-900">Jejak Langkah Agen AI</h2>
        {agentRuns.length > 0 && (
          <select
            value={selectedRunId}
            onChange={(e) => onSelectRun(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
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
          {finalAnswer && (
            <div className="rounded-2xl border border-ocean-200 bg-ocean-50/60 p-5">
              <h3 className="font-display text-base font-bold text-ocean-900">Jawaban Agen</h3>
              <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-sm text-ocean-900">
                {finalAnswer}
              </pre>
            </div>
          )}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-ocean-900">{agentLog.run.goal}</p>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                  {agentLog.trace.length} langkah
                </span>
                <StatusBadge value={agentLog.run.status} />
              </div>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Dibuat {formatDateTimeWib(agentLog.run.created_at)}
              {agentLog.run.finished_at
                ? ` · Selesai ${formatDateTimeWib(agentLog.run.finished_at)}`
                : ""}
            </p>
            {agentLog.run.tasks.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {agentLog.run.tasks.map((task, idx) => (
                  <div
                    key={`${task.tool}-${idx}`}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs"
                  >
                    <span className="font-medium text-slate-800">{task.label}</span>
                    <StatusBadge value={task.status} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            {agentLog.trace.map((entry) => {
              const showInput = Boolean(expandedIds[entry.id]);
              const hasInput = entry.input !== undefined && entry.input !== null;
              return (
                <div
                  key={entry.id}
                  className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(4,26,54,0.03)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                        Langkah {entry.step}
                      </span>
                      <span className="font-mono text-sm font-semibold text-ocean-800">
                        {entry.tool}
                      </span>
                      {entry.kind && (
                        <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                          {STEP_KIND_LABELS[entry.kind] ?? entry.kind}
                        </span>
                      )}
                      {entry.error_code && (
                        <span
                          title={`Langkah gagal: ${entry.error_code}`}
                          className="rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-700"
                        >
                          {entry.error_code}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {hasInput && (
                        <button
                          type="button"
                          onClick={() => toggleInput(entry.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100"
                        >
                          {showInput ? (
                            <>
                              <ChevronUp className="h-3.5 w-3.5" />
                              Sembunyikan Input
                            </>
                          ) : (
                            <>
                              <ChevronDown className="h-3.5 w-3.5" />
                              Lihat Input
                            </>
                          )}
                        </button>
                      )}
                      <span className="text-xs text-slate-500">
                        {formatDateTimeWib(entry.created_at)}
                      </span>
                    </div>
                  </div>
                  {entry.thinking && (
                    <p className="mt-2 text-xs italic text-slate-600">{entry.thinking}</p>
                  )}
                  {showInput && hasInput && (
                    <pre className="mt-2 overflow-x-auto rounded-xl border border-ocean-100 bg-ocean-50/50 p-3 font-mono text-[11px] text-ocean-900">
                      {JSON.stringify(entry.input, null, 2)}
                    </pre>
                  )}
                  <pre className="mt-2 overflow-x-auto rounded-xl bg-slate-50 p-3 font-mono text-xs text-slate-800">
                    {entry.output}
                  </pre>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
