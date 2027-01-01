import { Activity, ArrowRight, LogOut, RefreshCw, ShieldCheck, User } from "lucide-react";
import { useEffect } from "react";
import { Link, useNavigate } from "react-router";
import { PageHeader } from "../components/ui/PageHeader";
import { StatusBadge } from "../components/ui/StatusBadge";
import { APP_ENV_LABEL, USE_MOCK } from "../lib/env";
import { useAuthStore } from "../stores/auth.store";
import { useBoardStore } from "../stores/board.store";

export function TpiSettingsPage() {
  const { user, signOut } = useAuthStore();
  const { health, loadHealth } = useBoardStore();
  const navigate = useNavigate();

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  const handleLogout = async () => {
    await signOut();
    void navigate("/", { replace: true });
  };

  return (
    <div>
      <PageHeader
        title="Pengaturan & Status Sistem"
        description="Informasi akun pelelang TPI, konektivitas layanan backend/AI, serta ringkasan pengaman operasional."
        actions={
          <button
            type="button"
            onClick={() => void loadHealth()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" />
            Cek Status Layanan
          </button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ocean-50 text-ocean-700">
              <User className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-ocean-900">
                Akun Pelelang Aktif
              </h2>
              <p className="text-xs text-slate-500">Pemilik hak approval gate &amp; pelunasan.</p>
            </div>
          </div>

          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <dt className="text-slate-500">Nama</dt>
              <dd className="font-semibold text-slate-900">{user?.name ?? "—"}</dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <dt className="text-slate-500">Email</dt>
              <dd className="font-mono text-xs text-slate-800">{user?.email ?? "—"}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-500">Peran</dt>
              <dd>
                <StatusBadge value="locked" label="Pelelang TPI" />
              </dd>
            </div>
          </dl>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="mt-5 inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100"
          >
            <LogOut className="h-4 w-4" />
            Keluar dari Akun
          </button>
        </section>

        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ocean-50 text-ocean-700">
              <Activity className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-ocean-900">
                Status Layanan Backend
              </h2>
              <p className="text-xs text-slate-500">
                Data langsung dari <span className="font-mono">/api/health</span>.
              </p>
            </div>
          </div>

          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <dt className="text-slate-600">Mode Data</dt>
              <dd>
                <StatusBadge
                  value={USE_MOCK ? "fallback" : "approved"}
                  label={USE_MOCK ? "Mock JSON (In-Memory)" : "Backend API Live"}
                />
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <dt className="text-slate-600">Mode Lingkungan</dt>
              <dd>
                <StatusBadge
                  value={APP_ENV_LABEL === "PROD" ? "locked" : "running"}
                  label={APP_ENV_LABEL}
                />
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <dt className="text-slate-600">Database MySQL</dt>
              <dd>
                <StatusBadge
                  value={health?.db ? "approved" : "failed"}
                  label={health ? (health.db ? "Terhubung" : "Terputus") : "Memuat..."}
                />
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <dt className="text-slate-600">AI Service (:3001)</dt>
              <dd>
                <StatusBadge
                  value={health?.ai_service ? "approved" : "fallback"}
                  label={health ? (health.ai_service ? "Aktif" : "Belum Jalan") : "Memuat..."}
                />
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <dt className="text-slate-600">Storage Foto (RustFS S3)</dt>
              <dd>
                <StatusBadge
                  value={
                    USE_MOCK || health?.storage
                      ? "approved"
                      : health?.storage === false
                        ? "failed"
                        : "fallback"
                  }
                  label={
                    USE_MOCK
                      ? "Simulasi Mock"
                      : health?.storage === undefined
                        ? "Memuat..."
                        : health.storage
                          ? "Aktif (Privat)"
                          : "Tidak Aktif"
                  }
                />
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-600">Provider LLM</dt>
              <dd>
                <StatusBadge
                  value={health?.llm ? "llm" : "fallback"}
                  label={
                    health ? (health.llm ? "LLM Aktif" : "Fallback Deterministik") : "Memuat..."
                  }
                />
              </dd>
            </div>
          </dl>
        </section>

        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)] lg:col-span-2">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <ShieldCheck className="h-4.5 w-4.5" />
              </span>
              <div>
                <h2 className="font-display text-base font-bold text-ocean-900">
                  Pengaman Operasional
                </h2>
                <p className="text-xs text-slate-500">
                  Approval gate, batas nego, dan isolasi akses mitra dikunci deterministik di kode
                  server.
                </p>
              </div>
            </div>
            <Link
              to="/tpi/reports"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-ocean-200 bg-ocean-50 px-3.5 py-2 text-xs font-semibold text-ocean-800 transition hover:bg-ocean-100"
            >
              <span>Lihat Laporan &amp; Trace</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <p className="mt-3 text-xs text-slate-600">
            Pengaturan lingkungan server (mode WhatsApp Baileys/simulasi, batas token agent, dan
            auto-approve) dikelola melalui environment variable backend agar tidak dapat diubah
            secara tidak sengaja dari UI.
          </p>
        </section>
      </div>
    </div>
  );
}
