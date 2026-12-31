import { ArrowDownRight, Camera, Lock, Pencil, Trash2 } from "lucide-react";
import { getDeleteWindowSecondsLeft } from "../../lib/batchDeleteWindow";
import { formatKg, formatRupiah, shortCode } from "../../lib/format";
import type { SupplyItem } from "../../types/api";
import { StatusBadge } from "../ui/StatusBadge";

interface StockTableProps {
  items: SupplyItem[];
  nowMs: number;
  onPreviewPhoto: (item: SupplyItem) => void;
  onEdit: (item: SupplyItem) => void;
  onDowngrade: (item: SupplyItem) => void;
  onDelete: (item: SupplyItem) => void;
}

export function StockTable({
  items,
  nowMs,
  onPreviewPhoto,
  onEdit,
  onDowngrade,
  onDelete,
}: StockTableProps) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-3">Batch &amp; Asal</th>
            <th className="px-2.5 py-3">Total / Sisa</th>
            <th className="px-2.5 py-3">Harga</th>
            <th className="px-2.5 py-3">Kesegaran &amp; Es</th>
            <th className="px-2.5 py-3">Status</th>
            <th className="px-3 py-3 text-right">Aksi</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map((item) => {
            const photos = item.batch.photos ?? [];
            const firstPhoto = photos[0];
            const pct =
              item.batch.kg > 0
                ? Math.min(100, Math.round((item.allocated_kg / item.batch.kg) * 100))
                : 0;
            const canDowngrade = item.batch.grade === "A" && item.batch.status !== "expired";
            const isAllocatedLocked = item.allocated_kg > 0;
            const secondsLeft = getDeleteWindowSecondsLeft(item.batch.created_at, nowMs);
            const canDelete = !isAllocatedLocked && secondsLeft > 0;
            const lockTitle = isAllocatedLocked
              ? `Terkunci: sudah dialokasikan ${formatKg(item.allocated_kg)}`
              : "Terkunci: batas hapus 1 menit pertama sudah lewat";

            return (
              <tr key={item.batch.id} className="hover:bg-slate-50/80">
                <td className="px-3 py-3">
                  <div className="flex items-center gap-2.5">
                    {firstPhoto ? (
                      <button
                        type="button"
                        onClick={() => onPreviewPhoto(item)}
                        title="Lihat foto tangkapan"
                        className="group relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
                      >
                        <img
                          src={firstPhoto}
                          alt={`Foto ${item.batch.species}`}
                          className="h-full w-full object-cover transition group-hover:scale-105"
                        />
                        {photos.length > 1 && (
                          <span className="absolute bottom-0.5 right-0.5 rounded bg-ocean-900/80 px-1 font-mono text-[9px] font-bold text-white">
                            +{photos.length - 1}
                          </span>
                        )}
                      </button>
                    ) : (
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-slate-300">
                        <Camera className="h-4 w-4" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="font-semibold capitalize text-slate-900">
                          {item.batch.species}
                        </p>
                        <span
                          className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            item.batch.grade === "A"
                              ? "bg-ocean-100 text-ocean-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          Grade {item.batch.grade}
                        </span>
                      </div>
                      <p className="mt-0.5 max-w-[180px] truncate text-xs text-slate-500">
                        <span className="font-mono text-[11px] font-semibold text-slate-400">
                          {shortCode(item.batch.id)}
                        </span>
                        {(item.batch.origin_label || item.batch.condition_note) && (
                          <span> · {item.batch.origin_label ?? item.batch.condition_note}</span>
                        )}
                      </p>
                    </div>
                  </div>
                </td>

                <td className="px-2.5 py-3">
                  <div className="w-28">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="font-semibold text-slate-900">
                        {formatKg(item.batch.kg)}
                      </span>
                      <span className="text-slate-500">sisa {formatKg(item.remaining_kg)}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full transition-all ${
                          pct === 100 ? "bg-emerald-500" : "bg-ocean-600"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </td>

                <td className="whitespace-nowrap px-2.5 py-3 text-xs tabular-nums text-slate-800">
                  {item.batch.ask_price_per_kg
                    ? formatRupiah(item.batch.ask_price_per_kg)
                    : "Harga dasar"}
                </td>

                <td className="px-2.5 py-3">
                  <div className="flex flex-col items-start gap-1">
                    <StatusBadge
                      value={item.urgency}
                      label={`${item.freshness_minutes_left} mnt (${item.urgency})`}
                    />
                    <span className="text-[11px] font-medium capitalize text-slate-500">
                      Es {item.batch.ice}
                    </span>
                  </div>
                </td>

                <td className="px-2.5 py-3">
                  <StatusBadge value={item.batch.status} />
                </td>

                <td className="whitespace-nowrap px-3 py-3 text-right">
                  <div className="inline-flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => onEdit(item)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-ocean-800 transition hover:bg-ocean-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>

                    {canDowngrade && (
                      <button
                        type="button"
                        onClick={() => onDowngrade(item)}
                        title="Turunkan mutu Grade A menjadi B"
                        aria-label="Turun Grade A ke B"
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-1.5 py-1 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
                      >
                        <ArrowDownRight className="h-3.5 w-3.5" />
                        <span>A→B</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={!canDelete}
                      onClick={() => onDelete(item)}
                      title={
                        canDelete ? `Hapus salah input (sisa ${secondsLeft} detik)` : lockTitle
                      }
                      className="relative inline-flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50/70 p-1.5 text-rose-600 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-white disabled:text-slate-300 disabled:hover:bg-white"
                      aria-label={
                        canDelete
                          ? `Hapus batch (sisa ${secondsLeft} detik)`
                          : isAllocatedLocked
                            ? "Batch terkunci alokasi"
                            : "Batas hapus 1 menit sudah lewat"
                      }
                    >
                      {canDelete ? (
                        <>
                          <Trash2 className="h-3.5 w-3.5" />
                          <span className="pointer-events-none absolute -right-2 -top-2 rounded-full bg-rose-600 px-1 font-mono text-[9px] font-bold leading-[14px] tabular-nums text-white shadow-xs">
                            {secondsLeft}d
                          </span>
                        </>
                      ) : (
                        <Lock className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
