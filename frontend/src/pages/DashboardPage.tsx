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

  const activeSupply = supply.filter((item) => item.batch.status !== "expired");
  const expiredCount = supply.length - activeSupply.length;
  const totalSupplyKg = supply.reduce((sum, item) => sum + item.batch.kg, 0);
  const remainingSupplyKg = activeSupply.reduce((sum, item) => sum + item.remaining_kg, 0);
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
              className="whitespace-nowrap rounded-xl bg-ocean-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-ocean-700"
            >
              + Catat Tangkapan
            </Link>
            <Link
              to="/tpi/stock"
              className="whitespace-nowrap rounded-xl border border-ocean-200 bg-ocean-50 px-3 py-2 text-sm font-semibold text-ocean-800 transition hover:bg-ocean-100"
            >
              Kelola Stok
            </Link>
            <Link
              to="/tpi/allocations"
              className="whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Rencana Alokasi
            </Link>
            <button
              type="button"
              onClick={() => void loadPelelangOverview()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Muat ulang
            </button>
          </>
        }
      />

      {error && <AlertBanner tone="error" message={error} onClose={clearError} />}

      {health && !health.ai_service && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <p>
            <strong>AI service (port 3001) belum berjalan.</strong> Aplikasi tetap bisa dipakai
            penuh secara manual lewat <strong>Kelola Stok</strong> dan <strong>Susun Manual</strong>{" "}
            di Rencana Alokasi.
          </p>
          <div className="flex gap-2">
            <Link
              to="/tpi/stock"
              className="whitespace-nowrap rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100"
            >
              Input Stok Manual
            </Link>
            <Link
              to="/tpi/allocations"
              className="whitespace-nowrap rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100"
            >
              Alokasi Manual
            </Link>
          </div>
        </div>
      )}
      {health && health.ai_service && !health.llm && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
          <p>
            <strong>AI service aktif pada mode fallback deterministik</strong> (LLM API key kosong).
            Input &amp; alokasi manual tetap siap dipakai kapan pun.
          </p>
          <Link
            to="/tpi/allocations"
            className="whitespace-nowrap rounded-lg border border-sky-300 bg-white px-2.5 py-1 font-semibold text-sky-900 hover:bg-sky-100"
          >
            Buka Rencana Alokasi
          </Link>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Stok Hari Ini"
          value={formatKg(totalSupplyKg)}
          hint={`${supply.length} batch (${expiredCount > 0 ? `${expiredCount} kedaluwarsa` : "semua aktif"})`}
          tone="accent"
        />
        <StatCard
          label="Belum Dialokasikan"
          value={formatKg(remainingSupplyKg)}
          hint={
            remainingSupplyKg > 0 ? `Siap alokasi (non-expired)` : "Seluruh stok aktif teralokasi"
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
