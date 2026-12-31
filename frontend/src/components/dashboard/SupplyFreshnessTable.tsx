import { Link } from "react-router";
import { formatKg, formatRupiah } from "../../lib/format";
import type { SupplyItem } from "../../types/api";
import { EmptyState } from "../ui/EmptyState";
import { StatusBadge } from "../ui/StatusBadge";

interface SupplyFreshnessTableProps {
  supply: SupplyItem[];
}

export function SupplyFreshnessTable({ supply }: SupplyFreshnessTableProps) {
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-semibold text-slate-900">
          Stok Masuk &amp; Prioritas Kesegaran
        </h2>
        <Link to="/tpi/allocations" className="text-sm font-medium text-ocean-700 hover:underline">
          Kelola rencana alokasi →
        </Link>
      </div>

      {supply.length === 0 ? (
        <EmptyState
          title="Belum ada tangkapan hari ini"
          description="Mulai dari halaman Catat Tangkapan untuk mengekstrak batch suara atau teks."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Ikan</th>
                <th className="px-4 py-3">Grade</th>
                <th className="px-4 py-3">Es</th>
                <th className="px-4 py-3">Total / Sisa</th>
                <th className="px-4 py-3">Harga Minta</th>
                <th className="px-4 py-3">Sisa Kesegaran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {supply.map((item) => (
                <tr key={item.batch.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium capitalize text-slate-900">
                    {item.batch.species}
                  </td>
                  <td className="px-4 py-3">Grade {item.batch.grade}</td>
                  <td className="px-4 py-3">
                    <StatusBadge value={item.batch.ice} />
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    {formatKg(item.batch.kg)}{" "}
                    <span className="text-slate-500">/ sisa {formatKg(item.remaining_kg)}</span>
                  </td>
                  <td className="px-4 py-3 tabular-nums">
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
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
