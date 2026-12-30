import { Check, Plus, Trash2 } from "lucide-react";
import type { BatchInput, Grade, Ice } from "../../types/api";
import { AlertBanner } from "../ui/AlertBanner";
import { StatusBadge } from "../ui/StatusBadge";

interface BatchCorrectionPanelProps {
  drafts: BatchInput[];
  source: "llm" | "fallback" | null;
  warnings: string[];
  busy: boolean;
  onAddRow: () => void;
  onRemoveRow: (idx: number) => void;
  onUpdateRow: <K extends keyof BatchInput>(idx: number, key: K, value: BatchInput[K]) => void;
  onConfirm: () => void;
}

export function BatchCorrectionPanel({
  drafts,
  source,
  warnings,
  busy,
  onAddRow,
  onRemoveRow,
  onUpdateRow,
  onConfirm,
}: BatchCorrectionPanelProps) {
  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold text-slate-900">Layar Koreksi &amp; Konfirmasi</h2>
          {source && (
            <StatusBadge
              value={source}
              label={source === "llm" ? "Ekstraksi AI (LLM)" : "Fallback deterministik"}
            />
          )}
        </div>
        <button
          type="button"
          onClick={onAddRow}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Plus className="h-3.5 w-3.5" />
          Tambah Baris
        </button>
      </div>

      {warnings.length > 0 && (
        <AlertBanner tone="warning" message={`Catatan parser: ${warnings.join(" | ")}`} />
      )}

      <div className="space-y-3">
        {drafts.map((item, idx) => (
          <div
            key={idx}
            className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-6"
          >
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-slate-600">Jenis Ikan</label>
              <input
                type="text"
                value={item.species}
                onChange={(e) => onUpdateRow(idx, "species", e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">Berat (kg)</label>
              <input
                type="number"
                min={1}
                step="0.5"
                value={item.kg}
                onChange={(e) => onUpdateRow(idx, "kg", Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">Grade</label>
              <select
                value={item.grade}
                onChange={(e) => onUpdateRow(idx, "grade", e.target.value as Grade)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="A">Grade A</option>
                <option value="B">Grade B</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">Kondisi Es</label>
              <select
                value={item.ice}
                onChange={(e) => onUpdateRow(idx, "ice", e.target.value as Ice)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="aman">Aman</option>
                <option value="menipis">Menipis</option>
                <option value="habis">Habis</option>
              </select>
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="text-xs font-medium text-slate-600">Harga Minta</label>
                <input
                  type="number"
                  min={0}
                  placeholder="Opsional"
                  value={item.ask_price_per_kg ?? ""}
                  onChange={(e) =>
                    onUpdateRow(
                      idx,
                      "ask_price_per_kg",
                      e.target.value ? Number(e.target.value) : undefined,
                    )
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={() => onRemoveRow(idx)}
                className="rounded-md border border-rose-200 p-2 text-rose-600 hover:bg-rose-50"
                aria-label="Hapus baris"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-5 flex justify-end">
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          <Check className="h-4 w-4" />
          Konfirmasi &amp; Simpan Batch
        </button>
      </div>
    </section>
  );
}
