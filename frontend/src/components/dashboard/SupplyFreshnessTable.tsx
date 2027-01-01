import { ArrowRight, Camera } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { resolveMediaUrl } from "../../lib/api";
import { formatKg, formatRupiah } from "../../lib/format";
import type { SupplyItem } from "../../types/api";
import { EmptyState } from "../ui/EmptyState";
import { PhotoPreviewModal } from "../ui/PhotoPreviewModal";
import { StatusBadge } from "../ui/StatusBadge";

interface SupplyFreshnessTableProps {
  supply: SupplyItem[];
}

export function SupplyFreshnessTable({ supply }: SupplyFreshnessTableProps) {
  const [previewItem, setPreviewItem] = useState<SupplyItem | null>(null);

  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">
          Stok Masuk &amp; Prioritas Kesegaran
        </h2>
        <div className="flex items-center gap-4 text-sm font-medium text-ocean-700">
          <Link to="/tpi/stock" className="inline-flex items-center gap-1 hover:underline">
            <span>Kelola stok</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link to="/tpi/allocations" className="inline-flex items-center gap-1 hover:underline">
            <span>Rencana alokasi</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {supply.length === 0 ? (
        <EmptyState
          title="Belum ada tangkapan hari ini"
          description="Mulai dari halaman Catat Tangkapan untuk mengekstrak batch suara atau teks."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Ikan &amp; Asal</th>
                <th className="px-4 py-3">Grade</th>
                <th className="px-4 py-3">Es</th>
                <th className="px-4 py-3">Total / Sisa</th>
                <th className="px-4 py-3">Harga Minta</th>
                <th className="px-4 py-3">Sisa Kesegaran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {supply.map((item) => {
                const photos = item.batch.photos ?? [];
                const firstPhoto = photos[0];
                return (
                  <tr key={item.batch.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {firstPhoto ? (
                          <button
                            type="button"
                            onClick={() => setPreviewItem(item)}
                            title="Lihat foto kondisi ikan"
                            className="group relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
                          >
                            <img
                              src={resolveMediaUrl(firstPhoto)}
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
                          <p className="font-semibold capitalize text-slate-900">
                            {item.batch.species}
                          </p>
                          {(item.batch.origin_label || item.batch.condition_note) && (
                            <p className="max-w-[260px] truncate text-xs text-slate-500">
                              {item.batch.origin_label ?? item.batch.condition_note}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">Grade {item.batch.grade}</td>
                    <td className="px-4 py-3">
                      <StatusBadge value={item.batch.ice} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                      {formatKg(item.batch.kg)}{" "}
                      <span className="text-slate-500">/ sisa {formatKg(item.remaining_kg)}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                      {item.batch.ask_price_per_kg
                        ? formatRupiah(item.batch.ask_price_per_kg)
                        : "Harga dasar mitra"}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        value={item.urgency}
                        label={`${item.freshness_minutes_left} mnt (${item.urgency})`}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {previewItem && previewItem.batch.photos && (
        <PhotoPreviewModal
          photos={previewItem.batch.photos}
          title={`${previewItem.batch.species} · Grade ${previewItem.batch.grade}`}
          subtitle={previewItem.batch.origin_label ?? undefined}
          note={previewItem.batch.condition_note ?? undefined}
          onClose={() => setPreviewItem(null)}
        />
      )}
    </section>
  );
}
