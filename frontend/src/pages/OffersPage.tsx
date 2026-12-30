import { Clock, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { StatusBadge } from "../components/ui/StatusBadge";
import { api, extractApiError } from "../lib/api";
import { formatCountdown, formatKg, formatRupiah, shortCode } from "../lib/format";
import { useBoardStore } from "../stores/board.store";

export function OffersPage() {
  const { offers, partners, loading, error, loadOffers, clearError } = useBoardStore();
  const [nowMs, setNowMs] = useState(Date.now());
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    void loadOffers();
  }, [loadOffers]);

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
      const { data } = await api.post<Array<{ expired: string }>>("/api/offers/expire", {});
      setNotice({
        tone: "success",
        message: `${data.length} penawaran kedaluwarsa diproses & dialihkan otomatis bila ada mitra kandidat.`,
      });
      await loadOffers();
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
      const { data } = await api.post<{ next: string }>(`/api/offers/${offerId}/respond`, {
        action,
        ...(action === "accept" ? { approvedByPelelang: true } : {}),
      });
      setNotice({ tone: "success", message: data.next });
      await loadOffers();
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
        description="Pantau tanggapan mitra, hitung mundur deadline, dan putuskan negosiasi di luar batas izin."
        actions={
          <>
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
              onClick={() => void loadOffers()}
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
          title="Belum ada penawaran terkirim"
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
                <th className="px-4 py-3">Keputusan Pelelang</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {offers.map((offer) => (
                <tr key={offer.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                    {shortCode(offer.id)}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {partnerName(offer.partnerId)}
                  </td>
                  <td className="px-4 py-3">
                    {formatKg(offer.kg)} · {formatRupiah(offer.pricePerKg)}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {offer.negotiatedPricePerKg
                      ? `${formatKg(offer.negotiatedKg ?? offer.kg)} @ ${formatRupiah(offer.negotiatedPricePerKg)}`
                      : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge value={offer.status} />
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">
                    {offer.status === "sent" || offer.status === "negotiating"
                      ? formatCountdown(offer.deadlineAt, nowMs)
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
