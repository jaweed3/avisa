import { Clock, RefreshCw, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { StatusBadge } from "../components/ui/StatusBadge";
import { api, extractApiError, unwrap } from "../lib/api";
import { formatCountdown, formatKg, formatRupiah, shortCode } from "../lib/format";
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

  const partnerName = (partnerId: string) =>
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
      const res = await api.post<ApiEnvelope<OfferRespondData>>(`/api/offers/${offerId}/respond`, {
        action,
        ...(action === "accept" ? { approved_by_pelelang: true } : {}),
      });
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
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Kode</th>
                <th className="px-4 py-3">Mitra</th>
                <th className="px-4 py-3">Berat / Harga</th>
                <th className="px-4 py-3">Usul Nego</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Batas Waktu</th>
                <th className="px-4 py-3">Aksi Pelelang</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {offers.map((offer) => (
                <tr key={offer.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                    {shortCode(offer.id)}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {partnerName(offer.partner_id)}
                  </td>
                  <td className="px-4 py-3">
                    {formatKg(offer.kg)} · {formatRupiah(offer.price_per_kg)}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {offer.negotiated_price_per_kg
                      ? `${formatKg(offer.negotiated_kg ?? offer.kg)} @ ${formatRupiah(offer.negotiated_price_per_kg)}`
                      : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge value={offer.status} />
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">
                    {offer.status === "sent" || offer.status === "negotiating"
                      ? formatCountdown(offer.deadline_at, nowMs)
                      : "—"}
                  </td>
                  <td className="px-4 py-3">
                    {offer.status === "negotiating" ? (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busyId === offer.id}
                          onClick={() => void handleDecision(offer.id, "accept")}
                          className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          Setujui Nego
                        </button>
                        <button
                          type="button"
                          disabled={busyId === offer.id}
                          onClick={() => void handleDecision(offer.id, "reject")}
                          className="rounded-md border border-rose-300 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                        >
                          Tolak & Alihkan
                        </button>
                      </div>
                    ) : offer.status === "rejected" || offer.status === "expired" ? (
                      <button
                        type="button"
                        disabled={busyId === `redist:${offer.id}`}
                        onClick={() => void handleRedistribute(offer.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-ocean-300 bg-ocean-50 px-2.5 py-1 text-xs font-medium text-ocean-800 hover:bg-ocean-100 disabled:opacity-60"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Alihkan Ulang
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
