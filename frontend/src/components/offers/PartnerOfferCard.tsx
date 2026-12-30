import { useState } from "react";
import { formatCountdown, formatKg, formatRupiah, shortCode } from "../../lib/format";
import type { OfferRecord } from "../../types/api";
import { StatusBadge } from "../ui/StatusBadge";

interface PartnerOfferCardProps {
  offer: OfferRecord;
  nowMs: number;
  busy: boolean;
  onRespond: (
    offerId: string,
    payload: { action: "accept" | "reject" | "negotiate"; price_per_kg?: number; kg?: number },
  ) => Promise<void>;
}

export function PartnerOfferCard({ offer, nowMs, busy, onRespond }: PartnerOfferCardProps) {
  const [showNego, setShowNego] = useState(false);
  const [negoPrice, setNegoPrice] = useState(String(offer.price_per_kg));
  const [negoKg, setNegoKg] = useState(String(offer.kg));
  const active = offer.status === "sent";

  const handleToggleNego = () => {
    setShowNego((prev) => !prev);
    setNegoPrice(String(offer.price_per_kg));
    setNegoKg(String(offer.kg));
  };

  const handleSubmitNego = async () => {
    await onRespond(offer.id, {
      action: "negotiate",
      price_per_kg: Number(negoPrice),
      kg: Number(negoKg),
    });
    setShowNego(false);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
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
          {formatRupiah(offer.negotiated_price_per_kg)} sedang menunggu keputusan pelelang.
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
              disabled={busy}
              onClick={() => void onRespond(offer.id, { action: "accept" })}
              className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              Terima
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleToggleNego}
              className="rounded-lg border border-ocean-600 bg-ocean-50 px-3 py-2 text-xs font-semibold text-ocean-800"
            >
              Nego
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onRespond(offer.id, { action: "reject" })}
              className="rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
            >
              Tolak
            </button>
          </div>

          {showNego && (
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
                disabled={busy}
                onClick={() => void handleSubmitNego()}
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
}
