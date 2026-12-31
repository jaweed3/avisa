import { Anchor, Camera } from "lucide-react";
import { useState } from "react";
import { formatCountdown, formatKg, formatRupiah, shortCode } from "../../lib/format";
import type { OfferRecord } from "../../types/api";
import { PhotoPreviewModal } from "../ui/PhotoPreviewModal";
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
  const [showPhotos, setShowPhotos] = useState(false);
  const active = offer.status === "sent";
  const photos = offer.photos ?? [];
  const firstPhoto = photos[0];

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
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 font-mono text-xs font-semibold text-slate-600">
            {shortCode(offer.id)}
          </span>
          {offer.species && (
            <span className="truncate text-xs font-semibold capitalize text-ocean-800">
              {offer.species}
              {offer.grade ? ` · Grade ${offer.grade}` : ""}
            </span>
          )}
        </div>
        <StatusBadge value={offer.status} />
      </div>

      {/* Ringkasan visual akad: foto + asal kapal + kondisi fisik */}
      {(firstPhoto || offer.origin_label || offer.condition_note) && (
        <div className="mt-3 flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/80 p-2.5">
          {firstPhoto && (
            <button
              type="button"
              onClick={() => setShowPhotos(true)}
              className="group relative h-14 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
              title="Perbesar foto kondisi ikan"
            >
              <img
                src={firstPhoto}
                alt={offer.species ? `Foto ${offer.species}` : "Foto tangkapan"}
                className="h-full w-full object-cover transition group-hover:scale-105"
              />
              <span className="absolute bottom-1 right-1 inline-flex items-center gap-0.5 rounded bg-ocean-900/75 px-1 py-0.5 font-mono text-[9px] font-bold text-white">
                <Camera className="h-2.5 w-2.5" />
                {photos.length}
              </span>
            </button>
          )}
          <div className="min-w-0 flex-1 space-y-1 text-xs">
            {offer.origin_label && (
              <p className="flex items-center gap-1 truncate font-medium text-slate-700">
                <Anchor className="h-3 w-3 shrink-0 text-lagoon-teal" />
                <span className="truncate">{offer.origin_label}</span>
              </p>
            )}
            {offer.condition_note && (
              <p className="line-clamp-2 text-[11px] leading-snug text-slate-600">
                {offer.condition_note}
              </p>
            )}
            {offer.ice && (
              <div className="pt-0.5">
                <StatusBadge value={offer.ice} label={`Es ${offer.ice}`} />
              </div>
            )}
          </div>
        </div>
      )}

      <p className="mt-3 font-display text-lg font-bold tabular-nums text-ocean-900">
        {formatKg(offer.kg)} · {formatRupiah(offer.price_per_kg)}/kg
      </p>
      <p className="text-xs tabular-nums text-slate-600">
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
              className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              Terima
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleToggleNego}
              className="rounded-lg border border-ocean-600 bg-ocean-50 px-3 py-2 text-xs font-semibold text-ocean-800 transition hover:bg-ocean-100"
            >
              Nego
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onRespond(offer.id, { action: "reject" })}
              className="rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-60"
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

      {showPhotos && photos.length > 0 && (
        <PhotoPreviewModal
          photos={photos}
          title={
            offer.species
              ? `${offer.species}${offer.grade ? ` · Grade ${offer.grade}` : ""}`
              : `Penawaran ${shortCode(offer.id)}`
          }
          subtitle={offer.origin_label ?? undefined}
          note={offer.condition_note ?? undefined}
          onClose={() => setShowPhotos(false)}
        />
      )}
    </div>
  );
}
