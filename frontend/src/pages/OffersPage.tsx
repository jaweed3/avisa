import { Clock, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { OffersTable } from "../components/offers/OffersTable";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { api, extractApiError, unwrap } from "../lib/api";
import { formatKg } from "../lib/format";
import { useBoardStore } from "../stores/board.store";
import type { ApiEnvelope, OfferRespondData, OfferStatus, RedistributedOffer } from "../types/api";

const STATUS_OPTIONS: Array<{ value: OfferStatus | ""; label: string }> = [
  { value: "", label: "Semua Status" },
  { value: "sent", label: "Menunggu" },
  { value: "negotiating", label: "Eskalasi Nego" },
  { value: "accepted", label: "Diterima" },
  { value: "rejected", label: "Ditolak" },
  { value: "expired", label: "Kedaluwarsa" },
];

export function OffersPage() {
  const { offers, partners, loading, error, loadOffers, clearError } = useBoardStore();
  const [statusFilter, setStatusFilter] = useState<OfferStatus | "">("");
  const [nowMs, setNowMs] = useState(Date.now());
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    void loadOffers(statusFilter);
  }, [loadOffers, statusFilter]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const getPartnerName = (partnerId: string) =>
    partners.find((p) => p.id === partnerId)?.name ?? partnerId;

  const handleExpire = async () => {
    setBusyId("expire");
    setNotice(null);
    try {
      const res = await api.post<ApiEnvelope<{ items: Array<{ expired_offer_id: string }> }>>(
        "/api/offers/expire",
        {},
      );
      const count = unwrap(res).items.length;
      setNotice({
        tone: "success",
        message: `${count} penawaran kedaluwarsa diproses & dialihkan otomatis bila ada mitra kandidat.`,
      });
      await loadOffers(statusFilter);
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleRedistribute = async (offerId: string) => {
    setBusyId(`redist:${offerId}`);
    setNotice(null);
    try {
      const res = await api.post<ApiEnvelope<{ redistributed: RedistributedOffer | null }>>(
        `/api/offers/${offerId}/redistribute`,
        {},
      );
      const next = unwrap(res).redistributed;
      setNotice({
        tone: "success",
        message: next
          ? `Stok dialihkan ulang ke ${next.partner_name} (${formatKg(next.kg)}).`
          : "Belum ada mitra alternatif yang memenuhi kapasitas.",
      });
      await loadOffers(statusFilter);
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleDecision = async (offerId: string, action: "accept" | "reject") => {
    setBusyId(offerId);
    setNotice(null);
    try {
      const res = await api.post<ApiEnvelope<OfferRespondData>>(
        `/api/offers/${offerId}/approve-negotiation`,
        {
          decision: action,
          confirm: true,
        },
      );
      setNotice({ tone: "success", message: unwrap(res).next });
      await loadOffers(statusFilter);
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Daftar Penawaran & Status Mitra"
        description="Pantau tanggapan mitra, hitung mundur deadline, putuskan eskalasi nego, atau alihkan ulang stok."
        actions={
          <>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as OfferStatus | "")}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busyId === "expire"}
              onClick={() => void handleExpire()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-60"
            >
              <Clock className="h-4 w-4" />
              Proses Kedaluwarsa
            </button>
            <button
              type="button"
              onClick={() => void loadOffers(statusFilter)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Muat ulang
            </button>
          </>
        }
      />

      {error && <AlertBanner tone="error" message={error} onClose={clearError} />}
      {notice && (
        <AlertBanner tone={notice.tone} message={notice.message} onClose={() => setNotice(null)} />
      )}

      {offers.length === 0 ? (
        <EmptyState
          title="Belum ada penawaran pada filter ini"
          description="Setujui rencana alokasi untuk menerbitkan penawaran ke mitra."
        />
      ) : (
        <OffersTable
          offers={offers}
          nowMs={nowMs}
          busyId={busyId}
          getPartnerName={getPartnerName}
          onDecision={(id, action) => void handleDecision(id, action)}
          onRedistribute={(id) => void handleRedistribute(id)}
        />
      )}
    </div>
  );
}
