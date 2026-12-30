import { RefreshCw } from "lucide-react";
import { useEffect } from "react";
import { Link } from "react-router";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { StatCard } from "../components/ui/StatCard";
import { StatusBadge } from "../components/ui/StatusBadge";
import { formatKg, formatRupiah } from "../lib/format";
import { useBoardStore } from "../stores/board.store";

export function DashboardPage() {
  const {
    health,
    partners,
    demands,
    supply,
    offers,
    loading,
    error,
    loadHealth,
    loadPelelangOverview,
    clearError,
  } = useBoardStore();

  useEffect(() => {
    void loadHealth();
    void loadPelelangOverview();
  }, [loadHealth, loadPelelangOverview]);

  const totalSupplyKg = supply.reduce((sum, item) => sum + item.batch.kg, 0);
  const remainingSupplyKg = supply.reduce((sum, item) => sum + item.remaining_kg, 0);
  const totalCapacityKg = partners.reduce((sum, p) => sum + p.capacity_kg, 0);
  const activeOffers = offers.filter((o) => o.status === "sent" || o.status === "negotiating");
  const escalatedCount = offers.filter((o) => o.status === "negotiating").length;

  return (
    <div>
      <PageHeader
        title="Papan Operasional Pelelang"
        description="Ringkasan stok ikan masuk hari ini, sisa kesegaran dari domain server, dan kapasitas harian mitra."
        actions={
          <>
            <Link
              to="/intake"
              className="rounded-lg bg-ocean-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-ocean-700"
            >
              + Catat Tangkapan
            </Link>
            <button
              type="button"
              onClick={() => void loadPelelangOverview()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Muat ulang
            </button>
          </>
        }
      />

      {error && <AlertBanner tone="error" message={error} onClose={clearError} />}

      {health && !health.ai_service && (
        <AlertBanner
          tone="warning"
          message="AI service terpisah (port 3001) belum berjalan. Fitur ekstraksi suara/teks dan agent membutuhkan ai-service aktif."
        />
      )}
      {health && health.ai_service && !health.llm && (
        <AlertBanner
          tone="info"
          message="AI service aktif pada mode fallback deterministik (LLM_API_KEY kosong di ai-service)."
        />
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Stok Hari Ini"
          value={formatKg(totalSupplyKg)}
          hint={`${supply.length} batch tercatat`}
          tone="accent"
        />
        <StatCard
          label="Belum Dialokasikan"
          value={formatKg(remainingSupplyKg)}
          hint={
            remainingSupplyKg > 0 ? "Siap disusun ke rencana alokasi" : "Seluruh stok teralokasi"
          }
          tone={remainingSupplyKg > 0 ? "warning" : "default"}
        />
        <StatCard
          label="Kapasitas Mitra"
          value={formatKg(totalCapacityKg)}
          hint={`${partners.length} mitra aktif terdaftar`}
        />
        <StatCard
          label="Penawaran Aktif"
          value={String(activeOffers.length)}
          hint={
            escalatedCount > 0
              ? `${escalatedCount} nego menunggu keputusan pelelang`
              : "Tidak ada eskalasi aktif"
          }
          tone={escalatedCount > 0 ? "danger" : "default"}
        />
      </div>

      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Stok Masuk & Prioritas Kesegaran
          </h2>
          <Link to="/allocations" className="text-sm font-medium text-ocean-700 hover:underline">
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
                    <td className="px-4 py-3">
                      {formatKg(item.batch.kg)}{" "}
                      <span className="text-slate-500">/ sisa {formatKg(item.remaining_kg)}</span>
                    </td>
                    <td className="px-4 py-3">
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

      <section className="mt-8">
        <h2 className="mb-3 text-base font-semibold text-slate-900">
          Kapasitas & Kebutuhan Harian Mitra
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
                    <td className="px-4 py-3">
                      {formatKg(partner.capacity_kg)}{" "}
                      <span className="text-slate-500">(bebas {formatKg(freeKg)})</span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {formatRupiah(partner.base_price)} / {formatRupiah(partner.yesterday_price)} /{" "}
                      {formatRupiah(partner.tengkulak_price)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {partnerDemands.length === 0
                        ? "—"
                        : partnerDemands
                            .map(
                              (row) =>
                                `${row.demand.species ?? "Semua"} (${row.demand.grade}): ${formatKg(row.remaining_demand_kg)}`,
                            )
                            .join(" • ")}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
