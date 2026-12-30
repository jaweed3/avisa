import { formatKg, shortCode } from "../../lib/format";
import type { SupplyItem } from "../../types/api";

interface BatchSelectorCardProps {
  unallocated: SupplyItem[];
  selectedBatchIds: string[];
  busy: boolean;
  onToggleBatch: (batchId: string) => void;
  onPlan: () => void;
}

export function BatchSelectorCard({
  unallocated,
  selectedBatchIds,
  busy,
  onToggleBatch,
  onPlan,
}: BatchSelectorCardProps) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">
          Pilih Batch untuk Disusun Alokasinya
        </h2>
        <button
          type="button"
          disabled={selectedBatchIds.length === 0 || busy}
          onClick={onPlan}
          className="rounded-lg bg-ocean-600 px-4 py-2 text-sm font-medium text-white hover:bg-ocean-700 disabled:opacity-50"
        >
          {busy ? "Menyusun..." : `Susun Rencana (${selectedBatchIds.length} batch)`}
        </button>
      </div>

      {unallocated.length === 0 ? (
        <p className="text-sm text-slate-500">
          Tidak ada batch tersisa hari ini. Tambahkan batch di halaman Catat Tangkapan.
        </p>
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {unallocated.map((item) => {
            const checked = selectedBatchIds.includes(item.batch.id);
            return (
              <label
                key={item.batch.id}
                className={`flex cursor-pointer items-center justify-between rounded-lg border p-3 transition ${
                  checked ? "border-ocean-600 bg-ocean-50" : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleBatch(item.batch.id)}
                    className="h-4 w-4 accent-ocean-600"
                  />
                  <div>
                    <p className="text-sm font-medium capitalize text-slate-900">
                      {item.batch.species} · Grade {item.batch.grade}
                    </p>
                    <p className="text-xs text-slate-500">
                      Sisa {formatKg(item.remaining_kg)} · Es {item.batch.ice} ·{" "}
                      {item.freshness_minutes_left} mnt
                    </p>
                  </div>
                </div>
                <span className="text-xs font-medium text-slate-600">
                  {shortCode(item.batch.id)}
                </span>
              </label>
            );
          })}
        </div>
      )}
    </section>
  );
}
