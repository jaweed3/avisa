import { formatKg, formatRupiah } from "../../lib/format";
import type { DemandBoardRow, Partner } from "../../types/api";

interface PartnerCapacityTableProps {
  partners: Partner[];
  demands: DemandBoardRow[];
}

export function PartnerCapacityTable({ partners, demands }: PartnerCapacityTableProps) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-base font-semibold text-slate-900">
        Kapasitas &amp; Kebutuhan Harian Mitra
      </h2>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Mitra</th>
              <th className="px-4 py-3">Jenis</th>
              <th className="px-4 py-3">Grade</th>
              <th className="px-4 py-3">Kapasitas</th>
              <th className="px-4 py-3">Harga Dasar / Kemarin / Tengkulak</th>
              <th className="px-4 py-3">Sisa Demand</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {partners.map((partner) => {
              const partnerDemands = demands.filter((d) => d.demand.partner_id === partner.id);
              const freeKg = partnerDemands[0]?.capacity_free_kg ?? partner.capacity_kg;
              return (
                <tr key={partner.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">{partner.name}</td>
                  <td className="px-4 py-3 capitalize text-slate-600">{partner.kind}</td>
                  <td className="px-4 py-3">{partner.grades.join(", ")}</td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                    {formatKg(partner.capacity_kg)}{" "}
                    <span className="text-slate-500">(bebas {formatKg(freeKg)})</span>
                  </td>
                  <td className="px-4 py-3 text-xs tabular-nums text-slate-700">
                    {formatRupiah(partner.base_price)} / {formatRupiah(partner.yesterday_price)} /{" "}
                    {formatRupiah(partner.tengkulak_price)}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {partnerDemands.length === 0
                      ? "—"
                      : partnerDemands
                          .map((row) => {
                            const speciesLabel = row.demand.species
                              ? row.demand.species.charAt(0).toUpperCase() +
                                row.demand.species.slice(1)
                              : "Semua";
                            return `${speciesLabel} (${row.demand.grade}): ${formatKg(row.remaining_demand_kg)}`;
                          })
                          .join(" • ")}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
