import { Anchor, ArrowRight, Camera, Check, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { resolveMediaUrl } from "../../lib/api";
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
  const [confirmAction, setConfirmAction] = useState<"accept" | "reject" | null>(null);
  const active = offer.status === "sent";
  const photos = offer.photos ?? [];
  const firstPhoto = photos[0];

  useEffect(() => {
    if (!confirmAction) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setConfirmAction(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmAction]);

  const negoPriceNum = Math.round(Number(negoPrice));
  const negoKgNum = Number(negoKg);
  const negoError =
    !Number.isFinite(negoPriceNum) || negoPriceNum <= 0
      ? "Harga nego harus > Rp 0."
      : !Number.isFinite(negoKgNum) || negoKgNum <= 0
        ? "Berat nego harus > 0 kg."
        : negoKgNum > offer.kg
          ? `Berat nego tidak boleh melebihi tawaran (${formatKg(offer.kg)}).`
          : null;
  const negoDiff = negoPriceNum - offer.price_per_kg;

  const handleToggleNego = () => {
    setShowNego((prev) => !prev);
    setNegoPrice(String(offer.price_per_kg));
    setNegoKg(String(offer.kg));
  };

  const handleSubmitNego = async () => {
    if (negoError) return;
    await onRespond(offer.id, {
      action: "negotiate",
      price_per_kg: negoPriceNum,
      kg: negoKgNum,
    });
    setShowNego(false);
  };

  const handleConfirmRespond = async () => {
    if (!confirmAction) return;
    const act = confirmAction;
    setConfirmAction(null);
    await onRespond(offer.id, { action: act });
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
                src={resolveMediaUrl(firstPhoto)}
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

      {offer.status === "accepted" && (
        <Link
          to="/mitra/deals"
          className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
        >
          Lihat Tiket Ambil &amp; Tagihan
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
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
              onClick={() => setConfirmAction("accept")}
              className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              Terima
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleToggleNego}
              className="rounded-xl border border-ocean-600 bg-ocean-50 px-3 py-2 text-xs font-semibold text-ocean-800 transition hover:bg-ocean-100"
            >
              Nego
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmAction("reject")}
              className="rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-60"
            >
              Tolak
            </button>
          </div>

          {showNego && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-medium text-slate-600">Harga / kg (Rp)</label>
                  <input
                    type="number"
                    min={500}
                    step={1}
                    value={negoPrice}
                    onChange={(e) => setNegoPrice(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600">
                    Berat (maks {formatKg(offer.kg)})
                  </label>
                  <input
                    type="number"
                    min={0.5}
                    step="0.5"
                    max={offer.kg}
                    value={negoKg}
                    onChange={(e) => setNegoKg(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                  />
                </div>
              </div>
              {!negoError && (
                <p className="mt-2 text-[11px] tabular-nums text-slate-600">
                  Total usulan:{" "}
                  <strong>{formatRupiah(Math.round(negoKgNum * negoPriceNum))}</strong>{" "}
                  <span className={negoDiff >= 0 ? "text-emerald-700" : "text-amber-700"}>
                    ({negoDiff > 0 ? "+" : ""}
                    {formatRupiah(negoDiff)}/kg)
                  </span>
                </p>
              )}
              {negoError && <p className="mt-2 text-xs font-semibold text-rose-700">{negoError}</p>}
              <button
                type="button"
                disabled={busy || Boolean(negoError)}
                onClick={() => void handleSubmitNego()}
                className="mt-2.5 w-full rounded-xl bg-ocean-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-ocean-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Kirim Usul Nego
              </button>
            </div>
          )}
        </div>
      )}

      {confirmAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ocean-900/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Respon Penawaran"
        >
          <button
            type="button"
            aria-label="Tutup dialog"
            className="fixed inset-0 cursor-default"
            onClick={() => setConfirmAction(null)}
          />
          <div
            className={`relative z-10 w-full max-w-md overflow-hidden rounded-3xl border bg-white p-6 shadow-2xl ${
              confirmAction === "accept" ? "border-emerald-200" : "border-rose-200"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <span
                className={`flex h-10 w-10 items-center justify-center rounded-2xl ${
                  confirmAction === "accept"
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-rose-100 text-rose-700"
                }`}
              >
                {confirmAction === "accept" ? (
                  <Check className="h-5 w-5" strokeWidth={2.4} />
                ) : (
                  <X className="h-5 w-5" strokeWidth={2.4} />
                )}
              </span>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                aria-label="Tutup"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <h2 className="mt-4 font-display text-lg font-bold text-ocean-900">
              {confirmAction === "accept" ? "Terima Penawaran Ini?" : "Tolak Penawaran Ini?"}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              <strong className="capitalize text-slate-900">
                {offer.species ?? shortCode(offer.batch_id)}
              </strong>{" "}
              ({formatKg(offer.kg)} @ {formatRupiah(offer.price_per_kg)}/kg · Total{" "}
              <strong className="tabular-nums text-ocean-900">
                {formatRupiah(Math.round(offer.kg * offer.price_per_kg))}
              </strong>
              ).
            </p>
            <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              {confirmAction === "accept"
                ? "Setelah diterima, transaksi langsung terkunci dan kode tiket pengambilan (AVS-XXXX) diterbitkan di menu Transaksi & Tagihan."
                : "Penawaran akan ditandai ditolak dan kapasitas harian Anda dikembalikan. Stok dapat dialihkan ke mitra lain."}
            </p>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmRespond()}
                className={`rounded-xl px-4 py-2 text-sm font-semibold text-white transition disabled:opacity-60 ${
                  confirmAction === "accept"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-rose-600 hover:bg-rose-700"
                }`}
              >
                {confirmAction === "accept" ? "Ya, Terima & Kunci" : "Ya, Tolak Penawaran"}
              </button>
            </div>
          </div>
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
