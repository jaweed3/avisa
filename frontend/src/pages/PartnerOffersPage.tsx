import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { PartnerOfferCard } from "../components/offers/PartnerOfferCard";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { api, extractApiError, unwrap } from "../lib/api";
import { useBoardStore } from "../stores/board.store";
import type { ApiEnvelope, OfferRespondData, OfferStatus } from "../types/api";

const FILTER_OPTIONS: Array<{ value: OfferStatus | ""; label: string }> = [
  { value: "", label: "Semua" },
  { value: "sent", label: "Menunggu" },
  { value: "negotiating", label: "Eskalasi Nego" },
  { value: "accepted", label: "Diterima" },
  { value: "rejected", label: "Ditolak" },
  { value: "expired", label: "Kedaluwarsa" },
];

export function PartnerOffersPage() {
  const { offers, loading, error, loadMitraBoard, clearError } = useBoardStore();
  const [statusFilter, setStatusFilter] = useState<OfferStatus | "">("");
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

  const filteredOffers = statusFilter ? offers.filter((o) => o.status === statusFilter) : offers;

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
        title="Penawaran Masuk"
        description="Hanya penawaran milik akun mitra Anda yang ditampilkan. Terima, ajukan nego, atau tolak sebelum tenggat berakhir."
        actions={
          <button
            type="button"
            onClick={() => void loadMitraBoard()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Segarkan
          </button>
        }
      />

      {error && <AlertBanner tone="error" message={error} onClose={clearError} />}
      {notice && (
        <AlertBanner tone={notice.tone} message={notice.message} onClose={() => setNotice(null)} />
      )}

      <div className="mb-5 flex flex-wrap gap-2">
        {FILTER_OPTIONS.map((opt) => {
          const count = opt.value
            ? offers.filter((o) => o.status === opt.value).length
            : offers.length;
          const active = statusFilter === opt.value;
          return (
            <button
              key={opt.value || "all"}
              type="button"
              onClick={() => setStatusFilter(opt.value)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? "border-ocean-600 bg-ocean-600 text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-700 hover:border-ocean-200 hover:bg-ocean-50"
              }`}
            >
              {opt.label}
              <span
                className={`inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 py-0.5 font-sans text-[11px] font-semibold leading-none tabular-nums ${
                  active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {filteredOffers.length === 0 ? (
        <EmptyState
          title="Belum ada penawaran pada filter ini"
          description="Penawaran baru muncul otomatis begitu pelelang menyetujui rencana alokasi."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredOffers.map((offer) => (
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
    </div>
  );
}
