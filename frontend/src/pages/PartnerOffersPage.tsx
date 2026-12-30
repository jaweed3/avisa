import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { PartnerOfferCard } from "../components/offers/PartnerOfferCard";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { api, extractApiError, unwrap } from "../lib/api";
import { formatKg } from "../lib/format";
import { useBoardStore } from "../stores/board.store";
import type { ApiEnvelope, OfferRespondData } from "../types/api";

export function PartnerOffersPage() {
  const { offers, demands, loading, error, loadMitraBoard, clearError } = useBoardStore();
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
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Penawaran Masuk</h1>
          <p className="text-xs text-slate-600">
            Hanya penawaran milik akun mitra Anda yang ditampilkan.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadMitraBoard()}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Segarkan
        </button>
      </div>

      {error && <AlertBanner tone="error" message={error} onClose={clearError} />}
      {notice && (
        <AlertBanner tone={notice.tone} message={notice.message} onClose={() => setNotice(null)} />
      )}

      {demands.length > 0 && (
        <div className="rounded-xl border border-ocean-200 bg-ocean-50 p-3.5 text-xs text-ocean-900">
          <p className="font-semibold">Sisa Kebutuhan Hari Ini</p>
          <p className="mt-1">
            {demands
              .map(
                (row) =>
                  `${row.demand.species ?? "Semua"} (Grade ${row.demand.grade}): ${formatKg(row.remaining_demand_kg)}`,
              )
              .join(" · ")}
          </p>
        </div>
      )}

      {offers.length === 0 ? (
        <EmptyState
          title="Belum ada penawaran masuk"
          description="Penawaran baru muncul begitu pelelang menyetujui rencana alokasi."
        />
      ) : (
        <div className="space-y-3">
          {offers.map((offer) => (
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
