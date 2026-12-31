import { RefreshCw } from "lucide-react";
import { useEffect } from "react";
import { Link } from "react-router";
import { PartnerCapacityTable } from "../components/dashboard/PartnerCapacityTable";
import { SupplyFreshnessTable } from "../components/dashboard/SupplyFreshnessTable";
import { AlertBanner } from "../components/ui/AlertBanner";
import { PageHeader } from "../components/ui/PageHeader";
import { StatCard } from "../components/ui/StatCard";
import { formatKg } from "../lib/format";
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
              to="/tpi/intake"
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

      <SupplyFreshnessTable supply={supply} />
      <PartnerCapacityTable partners={partners} demands={demands} />
    </div>
  );
}
