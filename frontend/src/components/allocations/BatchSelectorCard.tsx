import { Sparkles } from "lucide-react";
import { Link } from "react-router";
import { formatKg, formatRupiah, shortCode } from "../../lib/format";
import type { SupplyItem } from "../../types/api";
import { StatusBadge } from "../ui/StatusBadge";

interface BatchSelectorCardProps {
  unallocated: SupplyItem[];
  expiredCount: number;
  selectedBatchIds: string[];
  busy: boolean;
  onToggleBatch: (batchId: string) => void;
  onSelectUrgent: () => void;
  onClearSelection: () => void;
  onPlan: () => void;
}

export function BatchSelectorCard({
  unallocated,
  expiredCount,
  selectedBatchIds,
  busy,
  onToggleBatch,
  onSelectUrgent,
  onClearSelection,
  onPlan,
}: BatchSelectorCardProps) {
  const urgentCount = unallocated.filter(
    (i) => i.urgency === "kritis" || i.urgency === "segera",
  ).length;
  const selectedKg = unallocated
    .filter((i) => selectedBatchIds.includes(i.batch.id))
    .reduce((sum, i) => sum + i.remaining_kg, 0);

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-ocean-900">
            <Sparkles className="h-4 w-4 text-ocean-600" />
            Pilih Batch untuk Disusun Otomatis
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Mengurutkan batch paling mendesak dulu dan membagi sesuai demand &amp; sisa kapasitas
            mitra.
            {expiredCount > 0 && (
              <span className="ml-1 font-medium text-amber-700">
                ({expiredCount} batch kedaluwarsa otomatis dikecualikan.)
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {urgentCount > 0 && (
            <button
              type="button"
              onClick={onSelectUrgent}
              className="whitespace-nowrap rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
            >
              Pilih Mendesak ({urgentCount})
            </button>
          )}
          {selectedBatchIds.length > 0 && (
            <button
              type="button"
              onClick={onClearSelection}
              className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              Bersihkan
            </button>
          )}
          <button
            type="button"
            disabled={selectedBatchIds.length === 0 || busy}
            onClick={onPlan}
            className="whitespace-nowrap rounded-xl bg-ocean-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-ocean-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy
              ? "Menyusun..."
              : `Susun Rencana (${selectedBatchIds.length} batch${selectedKg > 0 ? ` · ${formatKg(selectedKg)}` : ""})`}
          </button>
        </div>
      </div>

      {unallocated.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-5 text-center">
          <p className="text-sm text-slate-600">Tidak ada batch aktif tersisa hari ini.</p>
          <Link
            to="/tpi/stock"
            className="mt-2 inline-flex items-center rounded-xl border border-ocean-200 bg-ocean-50 px-3 py-1.5 text-xs font-semibold text-ocean-800 transition hover:bg-ocean-100"
          >
            Tambah / Kelola Stok
          </Link>
        </div>
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {unallocated.map((item) => {
            const checked = selectedBatchIds.includes(item.batch.id);
            return (
              <label
                key={item.batch.id}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 transition ${
                  checked
                    ? "border-ocean-600 bg-ocean-50/80 ring-1 ring-ocean-200"
                    : "border-slate-200 bg-white hover:border-ocean-200 hover:bg-slate-50"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleBatch(item.batch.id)}
                    className="h-4 w-4 shrink-0 accent-ocean-600"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="font-semibold capitalize text-slate-900">
                        {item.batch.species}
                      </p>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          item.batch.grade === "A"
                            ? "bg-ocean-100 text-ocean-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        Grade {item.batch.grade}
                      </span>
                      <StatusBadge
                        value={item.urgency}
                        label={`${item.freshness_minutes_left} mnt`}
                      />
                    </div>
                    <p className="mt-0.5 text-xs tabular-nums text-slate-500">
                      Sisa <strong className="text-slate-700">{formatKg(item.remaining_kg)}</strong>{" "}
                      · Es {item.batch.ice} ·{" "}
                      {item.batch.ask_price_per_kg
                        ? formatRupiah(item.batch.ask_price_per_kg)
                        : "Harga dasar"}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-400">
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
