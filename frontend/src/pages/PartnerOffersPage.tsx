import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { StatusBadge } from "../components/ui/StatusBadge";
import { api, extractApiError, unwrap } from "../lib/api";
import { formatCountdown, formatKg, formatRupiah, shortCode } from "../lib/format";
import { useBoardStore } from "../stores/board.store";
import type { ApiEnvelope, OfferRespondData } from "../types/api";

export function PartnerOffersPage() {
  const { offers, demands, loading, error, loadMitraBoard, clearError } = useBoardStore();
  const [nowMs, setNowMs] = useState(Date.now());
  const [negoOfferId, setNegoOfferId] = useState<string | null>(null);
  const [negoPrice, setNegoPrice] = useState("");
  const [negoKg, setNegoKg] = useState("");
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
      setNegoOfferId(null);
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
          {offers.map((offer) => {
            const active = offer.status === "sent";
            return (
              <div key={offer.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-600">
                    {shortCode(offer.id)}
                  </span>
                  <StatusBadge value={offer.status} />
                </div>

                <p className="mt-2 text-lg font-semibold text-slate-900">
                  {formatKg(offer.kg)} · {formatRupiah(offer.price_per_kg)}/kg
                </p>
                <p className="text-xs text-slate-600">
                  Estimasi nilai: {formatRupiah(Math.round(offer.kg * offer.price_per_kg))}
                </p>

                {(offer.status === "sent" || offer.status === "negotiating") && (
                  <p className="mt-1 font-mono text-xs text-amber-800">
                    Sisa waktu: {formatCountdown(offer.deadline_at, nowMs)}
                  </p>
                )}

                {offer.status === "negotiating" && offer.negotiated_price_per_kg && (
                  <p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900">
                    Usulan nego {formatKg(offer.negotiated_kg ?? offer.kg)} @{" "}
                    {formatRupiah(offer.negotiated_price_per_kg)} sedang menunggu keputusan
                    pelelang.
                  </p>
                )}

                {offer.status === "rejected" && (
                  <p className="mt-2 text-xs text-rose-700">
                    Penawaran ditolak. Stok dapat dialihkan ke mitra alternatif.
                  </p>
                )}

                {active && (
                  <div className="mt-4 space-y-3">
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        disabled={busyId === offer.id}
                        onClick={() => void respond(offer.id, { action: "accept" })}
                        className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                      >
                        Terima
                      </button>
                      <button
                        type="button"
                        disabled={busyId === offer.id}
                        onClick={() => {
                          setNegoOfferId(negoOfferId === offer.id ? null : offer.id);
                          setNegoPrice(String(offer.price_per_kg));
                          setNegoKg(String(offer.kg));
                        }}
                        className="rounded-lg border border-ocean-600 bg-ocean-50 px-3 py-2 text-xs font-semibold text-ocean-800"
                      >
                        Nego
                      </button>
                      <button
                        type="button"
                        disabled={busyId === offer.id}
                        onClick={() => void respond(offer.id, { action: "reject" })}
                        className="rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                      >
                        Tolak
                      </button>
                    </div>

                    {negoOfferId === offer.id && (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-xs text-slate-600">Harga / kg (Rp)</label>
                            <input
                              type="number"
                              min={1}
                              value={negoPrice}
                              onChange={(e) => setNegoPrice(e.target.value)}
                              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                            />
                          </div>
                          <div>
                            <label className="text-xs text-slate-600">Berat (kg)</label>
                            <input
                              type="number"
                              min={1}
                              max={offer.kg}
                              value={negoKg}
                              onChange={(e) => setNegoKg(e.target.value)}
                              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                            />
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busyId === offer.id}
                          onClick={() =>
                            void respond(offer.id, {
                              action: "negotiate",
                              price_per_kg: Number(negoPrice),
                              kg: Number(negoKg),
                            })
                          }
                          className="mt-2.5 w-full rounded-lg bg-ocean-600 px-3 py-2 text-xs font-semibold text-white hover:bg-ocean-700 disabled:opacity-60"
                        >
                          Kirim Usul Nego
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
