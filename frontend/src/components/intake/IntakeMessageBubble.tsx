import { AlertCircle, ArrowRight, CheckCircle2, Lock, Mic, RotateCcw, Trash2 } from "lucide-react";
import { Link } from "react-router";
import { getDeleteWindowSecondsLeft } from "../../lib/batchDeleteWindow";
import { formatKg, shortCode } from "../../lib/format";
import type { BatchInput } from "../../types/api";
import { StatusBadge } from "../ui/StatusBadge";
import { BatchCorrectionPanel } from "./BatchCorrectionPanel";
import { formatTimeWib, type IntakeChatMessage, type SavedIntakeBatch } from "./types";

interface IntakeMessageBubbleProps {
  message: IntakeChatMessage;
  busy: boolean;
  nowMs: number;
  onAddRow: (messageId: string) => void;
  onRemoveRow: (messageId: string, idx: number) => void;
  onUpdateRow: <K extends keyof BatchInput>(
    messageId: string,
    idx: number,
    key: K,
    value: BatchInput[K],
  ) => void;
  onConfirm: (messageId: string) => void;
  onRetry: (text: string) => void;
  onRequestDeleteSaved: (messageId: string, batch: SavedIntakeBatch) => void;
}

function AssistantAvatar() {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-ocean-600 to-lagoon-teal shadow-xs">
      <img
        src="/assets/logos/png/logo-avisa-dark-bg.png"
        alt="Avisa AI"
        className="h-5 w-5 object-contain"
      />
    </span>
  );
}

export function IntakeTypingBubble({ label }: { label: string }) {
  return (
    <div className="flex items-start gap-2.5">
      <AssistantAvatar />
      <div className="rounded-2xl rounded-bl-md border border-ocean-100 bg-white px-4 py-3 shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span className="flex gap-1" aria-hidden="true">
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ocean-600 [animation-delay:-0.25s]" />
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-lagoon-teal [animation-delay:-0.12s]" />
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-teal-bright" />
          </span>
          <span>{label}</span>
        </div>
      </div>
    </div>
  );
}

export function IntakeMessageBubble({
  message,
  busy,
  nowMs,
  onAddRow,
  onRemoveRow,
  onUpdateRow,
  onConfirm,
  onRetry,
  onRequestDeleteSaved,
}: IntakeMessageBubbleProps) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] sm:max-w-[75%]">
          <div className="rounded-2xl rounded-br-md bg-gradient-to-br from-ocean-600 to-ocean-700 px-4 py-2.5 text-sm text-white shadow-sm">
            {message.audioFileName && (
              <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-ocean-50">
                <Mic className="h-3 w-3" />
                {message.audioFileName}
              </div>
            )}
            <p className="whitespace-pre-wrap leading-relaxed">{message.text}</p>
          </div>
          <p className="mt-1 text-right text-[10px] text-slate-400">
            {formatTimeWib(message.timestamp)} WIB
          </p>
        </div>
      </div>
    );
  }

  if (message.kind === "error") {
    return (
      <div className="flex items-start gap-2.5">
        <AssistantAvatar />
        <div className="max-w-[92%] sm:max-w-[82%]">
          <div className="rounded-2xl rounded-bl-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div className="space-y-2">
                <p>{message.text}</p>
                {message.retryText && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onRetry(message.retryText!)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Coba Lagi
                  </button>
                )}
              </div>
            </div>
          </div>
          <p className="mt-1 text-[10px] text-slate-400">{formatTimeWib(message.timestamp)} WIB</p>
        </div>
      </div>
    );
  }

  if (message.kind === "saved-followup") {
    return (
      <div className="flex items-start gap-2.5">
        <AssistantAvatar />
        <div className="max-w-[92%] sm:max-w-[82%]">
          <div className="rounded-2xl rounded-bl-md border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white px-4 py-3.5 text-sm text-slate-800 shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-emerald-600" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-emerald-900">{message.text}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link
                    to="/tpi/allocations"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-ocean-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-ocean-700"
                  >
                    Susun Rencana Alokasi
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    to="/tpi/stock"
                    className="inline-flex items-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Kelola Stok
                  </Link>
                </div>
              </div>
            </div>
          </div>
          <p className="mt-1 text-[10px] text-slate-400">{formatTimeWib(message.timestamp)} WIB</p>
        </div>
      </div>
    );
  }

  if (message.kind !== "draft" && message.kind !== "saved") {
    return null;
  }

  const draft = message;

  return (
    <div className="flex items-start gap-2.5">
      <AssistantAvatar />
      <div className="min-w-0 max-w-[92%] flex-1 sm:max-w-[88%]">
        <div className="rounded-2xl rounded-bl-md border border-ocean-100 bg-white px-4 py-3.5 shadow-[0_1px_3px_rgba(4,26,54,0.05)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-slate-800">{draft.text}</p>
            <StatusBadge
              value={draft.kind === "saved" ? "approved" : draft.source}
              label={
                draft.kind === "saved"
                  ? "Tersimpan"
                  : draft.source === "llm"
                    ? "Ekstraksi AI"
                    : "Fallback Deterministik"
              }
            />
          </div>

          {draft.warnings.length > 0 && draft.kind === "draft" && (
            <div className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <strong className="font-semibold">Periksa ulang:</strong> {draft.warnings.join(" | ")}
            </div>
          )}

          {draft.kind === "draft" ? (
            <BatchCorrectionPanel
              drafts={draft.batches}
              busy={busy}
              onAddRow={() => onAddRow(draft.id)}
              onRemoveRow={(idx) => onRemoveRow(draft.id, idx)}
              onUpdateRow={(idx, key, val) => onUpdateRow(draft.id, idx, key, val)}
              onConfirm={() => onConfirm(draft.id)}
            />
          ) : (
            <div className="mt-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  <strong>
                    {draft.savedCount ?? draft.batches.length} batch ·{" "}
                    {formatKg(
                      draft.savedKg ??
                        draft.batches.reduce((sum, item) => sum + (Number(item.kg) || 0), 0),
                    )}
                  </strong>{" "}
                  dikonfirmasi dan terkirim ke papan stok.
                </span>
              </div>

              {draft.savedBatches && draft.savedBatches.length > 0 && (
                <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                  {draft.savedBatches.map((saved) => {
                    const secondsLeft = saved.deleted
                      ? 0
                      : getDeleteWindowSecondsLeft(saved.created_at, nowMs);
                    return (
                      <div
                        key={saved.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-xs ring-1 ring-slate-200/70"
                      >
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <span
                            className={`font-semibold capitalize ${
                              saved.deleted ? "text-slate-400 line-through" : "text-slate-800"
                            }`}
                          >
                            {saved.species}
                          </span>
                          <span className="font-mono text-[10px] font-semibold text-slate-400">
                            {shortCode(saved.id)}
                          </span>
                          <span className="tabular-nums text-slate-600">
                            Grade {saved.grade} · {formatKg(saved.kg)}
                          </span>
                        </div>

                        {saved.deleted ? (
                          <span className="whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                            Dihapus
                          </span>
                        ) : secondsLeft > 0 ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onRequestDeleteSaved(draft.id, saved)}
                            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Hapus</span>
                            <span className="font-mono tabular-nums">({secondsLeft}d)</span>
                          </button>
                        ) : (
                          <span
                            title="Batas hapus 1 menit pertama sudah lewat"
                            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500"
                          >
                            <Lock className="h-2.5 w-2.5" />
                            Terkunci
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
        <p className="mt-1 text-[10px] text-slate-400">{formatTimeWib(draft.timestamp)} WIB</p>
      </div>
    </div>
  );
}
