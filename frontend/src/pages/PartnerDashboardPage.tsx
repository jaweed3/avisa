import { ArrowRight, MessageCircle, RefreshCw, Settings, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { PartnerOfferCard } from "../components/offers/PartnerOfferCard";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { StatCard } from "../components/ui/StatCard";
import { api, extractApiError, unwrap } from "../lib/api";
import { formatKg, formatRupiah } from "../lib/format";
import { useBoardStore } from "../stores/board.store";
import type { ApiEnvelope, OfferRespondData } from "../types/api";

export function PartnerDashboardPage() {
  const { offers, demands, deals, partnerProfile, loading, error, loadMitraBoard, clearError } =
    useBoardStore();
  const [nowMs, setNowMs] = useState(Date.now());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    void loadMitraBoard();
  }, [loadMitraBoard]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const pendingOffers = offers.filter((o) => o.status === "sent");
  const negotiatingOffers = offers.filter((o) => o.status === "negotiating");
  const urgentOffers = [...pendingOffers, ...negotiatingOffers].slice(0, 3);
  const freeCapacityKg = demands[0]?.capacity_free_kg ?? partnerProfile?.capacity_kg ?? 0;
  const openReceivable = deals
    .filter((d) => d.status !== "cancelled")
    .reduce((sum, d) => sum + Math.max(0, d.receivable - d.paid_amount), 0);

  const respond = async (
    offerId: string,
    payload: { action: "accept" | "reject" | "negotiate"; price_per_kg?: number; kg?: number },
  ) => {
    setBusyId(offerId);
    setNotice(null);
    try {
      const res = await api.post<ApiEnvelope<OfferRespondData>>(
        `/api/offers/${offerId}/respond`,
        payload,
      );
      setNotice({ tone: "success", message: unwrap(res).next });
      await loadMitraBoard();
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title={partnerProfile ? `Halo, ${partnerProfile.name}` : "Ringkasan Portal Mitra"}
        description="Pantau penawaran masuk, sisa kapasitas harian, dan ringkasan tagihan Anda."
        actions={
          <>
            <Link
              to="/mitra/offers"
              className="inline-flex items-center gap-1.5 rounded-xl bg-ocean-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-ocean-700"
            >
              Penawaran Masuk
              <ArrowRight className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={() => void loadMitraBoard()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Segarkan
            </button>
          </>
        }
      />

      {error && <AlertBanner tone="error" message={error} onClose={clearError} />}
      {notice && (
        <AlertBanner tone={notice.tone} message={notice.message} onClose={() => setNotice(null)} />
      )}

      {partnerProfile && !partnerProfile.phone && (
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-sm text-amber-900">
            <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold">Nomor WhatsApp belum terhubung</p>
              <p className="text-xs text-amber-800">
                Tambahkan nomor WhatsApp di Pengaturan agar penawaran &amp; pengingat tenggat waktu
                bisa dikirim otomatis.
              </p>
            </div>
          </div>
          <Link
            to="/mitra/settings"
            className="inline-flex shrink-0 items-center justify-center rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700"
          >
            Atur WhatsApp
          </Link>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Penawaran Menunggu"
          value={String(pendingOffers.length)}
          hint={
            pendingOffers.length > 0
              ? "Perlu respon sebelum tenggat habis"
              : "Tidak ada penawaran baru"
          }
          tone={pendingOffers.length > 0 ? "accent" : "default"}
        />
        <StatCard
          label="Eskalasi Nego"
          value={String(negotiatingOffers.length)}
          hint={
            negotiatingOffers.length > 0
              ? "Menunggu keputusan pelelang TPI"
              : "Tidak ada nego tertahan"
          }
          tone={negotiatingOffers.length > 0 ? "warning" : "default"}
        />
        <StatCard
          label="Sisa Kapasitas Hari Ini"
          value={formatKg(freeCapacityKg)}
          hint={
            partnerProfile ? `Dari total ${formatKg(partnerProfile.capacity_kg)}` : "Memuat data..."
          }
        />
        <StatCard
          label="Sisa Tagihan Terbuka"
          value={formatRupiah(openReceivable)}
          hint={`${deals.filter((d) => d.status === "locked").length} transaksi aktif`}
          tone={openReceivable > 0 ? "danger" : "default"}
        />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-ocean-900">
              Penawaran Perlu Respon Segera
            </h2>
            <Link
              to="/mitra/offers"
              className="inline-flex items-center gap-1 text-xs font-semibold text-ocean-700 hover:underline"
            >
              <span>Lihat semua ({offers.length})</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {urgentOffers.length === 0 ? (
            <EmptyState
              title="Belum ada penawaran aktif"
              description="Penawaran baru akan tampil di sini segera setelah pelelang menyetujui rencana alokasi."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {urgentOffers.map((offer) => (
                <PartnerOfferCard
                  key={offer.id}
                  offer={offer}
                  nowMs={nowMs}
                  busy={busyId === offer.id}
                  onRespond={respond}
                />
              ))}
            </div>
          )}
        </section>

        <section className="space-y-4">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
            <h2 className="font-display text-base font-bold text-ocean-900">
              Profil &amp; Acuan Harga
            </h2>
            {partnerProfile ? (
              <dl className="mt-4 space-y-2.5 text-sm">
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500">Jenis Mitra</dt>
                  <dd className="font-semibold capitalize text-slate-900">{partnerProfile.kind}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500">Grade Diterima</dt>
                  <dd className="font-semibold text-slate-900">
                    Grade {partnerProfile.grades.join(", ")}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500">Kapasitas Harian</dt>
                  <dd className="font-semibold tabular-nums text-slate-900">
                    {formatKg(partnerProfile.capacity_kg)}
                  </dd>
                </div>
                <div className="border-t border-slate-100 pt-2.5">
                  <div className="flex items-center justify-between">
                    <dt className="text-slate-500">Harga Dasar</dt>
                    <dd className="font-semibold tabular-nums text-ocean-700">
                      {formatRupiah(partnerProfile.base_price)}/kg
                    </dd>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-xs">
                    <dt className="text-slate-500">Kemarin / Tengkulak</dt>
                    <dd className="tabular-nums text-slate-700">
                      {formatRupiah(partnerProfile.yesterday_price)} /{" "}
                      {formatRupiah(partnerProfile.tengkulak_price)}
                    </dd>
                  </div>
                </div>
                <div className="border-t border-slate-100 pt-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <dt className="text-slate-500">WhatsApp</dt>
                    <dd className="font-mono font-semibold text-slate-800">
                      {partnerProfile.phone ?? "Belum diatur"}
                    </dd>
                  </div>
                </div>
              </dl>
            ) : (
              <p className="mt-3 text-xs text-slate-500">Memuat profil mitra...</p>
            )}

            <div className="mt-5 grid grid-cols-2 gap-2">
              <Link
                to="/mitra/demands"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-ocean-200 bg-ocean-50 px-3 py-2 text-xs font-semibold text-ocean-800 transition hover:bg-ocean-100"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Kebutuhan Harian
              </Link>
              <Link
                to="/mitra/settings"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <Settings className="h-3.5 w-3.5" />
                Pengaturan
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
