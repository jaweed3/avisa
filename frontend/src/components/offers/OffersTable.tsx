import { Camera, RotateCcw } from "lucide-react";
import { formatCountdown, formatKg, formatRupiah, shortCode } from "../../lib/format";
import type { OfferRecord } from "../../types/api";
import { StatusBadge } from "../ui/StatusBadge";

interface OffersTableProps {
  offers: OfferRecord[];
  nowMs: number;
  busyId: string | null;
  getPartnerName: (partnerId: string) => string;
  onPreviewPhoto: (offer: OfferRecord) => void;
  onRequestDecision: (offer: OfferRecord, action: "accept" | "reject") => void;
  onRequestRedistribute: (offer: OfferRecord) => void;
}

const STATUS_LABELS: Record<OfferRecord["status"], string> = {
  sent: "Menunggu",
  negotiating: "Eskalasi Nego",
  accepted: "Diterima",
  rejected: "Ditolak",
  expired: "Kedaluwarsa",
};

export function OffersTable({
  offers,
  nowMs,
  busyId,
  getPartnerName,
  onPreviewPhoto,
  onRequestDecision,
  onRequestRedistribute,
}: OffersTableProps) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
      <table className="w-full min-w-[740px] text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-3">Penawaran &amp; Ikan</th>
            <th className="px-2.5 py-3">Mitra</th>
            <th className="px-2.5 py-3">Tawaran</th>
            <th className="px-2.5 py-3">Usul Nego</th>
            <th className="px-2.5 py-3">Status &amp; Batas</th>
            <th className="px-3 py-3 text-right">Aksi</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {offers.map((offer) => {
            const photos = offer.photos ?? [];
            const firstPhoto = photos[0];
            const negoDiff =
              offer.negotiated_price_per_kg !== null
                ? offer.negotiated_price_per_kg - offer.price_per_kg
                : null;
            const countdown =
              offer.status === "sent" || offer.status === "negotiating"
                ? formatCountdown(offer.deadline_at, nowMs)
                : null;
            const alreadyRedistributed = Boolean(offer.redistributed_offer_id);

            return (
              <tr key={offer.id} className="hover:bg-slate-50/80">
                <td className="px-3 py-3">
                  <div className="flex items-center gap-2.5">
                    {firstPhoto ? (
                      <button
                        type="button"
                        onClick={() => onPreviewPhoto(offer)}
                        title="Lihat foto tangkapan"
                        className="group relative h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
                      >
                        <img
                          src={firstPhoto}
                          alt={`Foto ${offer.species ?? "ikan"}`}
                          className="h-full w-full object-cover transition group-hover:scale-105"
                        />
                        {photos.length > 1 && (
                          <span className="absolute bottom-0.5 right-0.5 rounded bg-ocean-900/80 px-1 font-mono text-[8px] font-bold text-white">
                            +{photos.length - 1}
                          </span>
                        )}
                      </button>
                    ) : (
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-slate-300">
                        <Camera className="h-3.5 w-3.5" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold capitalize text-slate-900">
                          {offer.species ?? shortCode(offer.batch_id)}
                        </span>
                        {offer.grade && (
                          <span
                            className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              offer.grade === "A"
                                ? "bg-ocean-100 text-ocean-800"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            Grade {offer.grade}
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-[10px] font-semibold text-slate-400">
                        {shortCode(offer.id)}
                      </p>
                    </div>
                  </div>
                </td>

                <td className="px-2.5 py-3 text-xs font-semibold text-slate-800">
                  {getPartnerName(offer.partner_id)}
                </td>

                <td className="whitespace-nowrap px-2.5 py-3 text-xs tabular-nums">
                  <p className="font-semibold text-slate-900">{formatKg(offer.kg)}</p>
                  <p className="text-slate-500">{formatRupiah(offer.price_per_kg)}</p>
                </td>

                <td className="whitespace-nowrap px-2.5 py-3 text-xs tabular-nums">
                  {offer.negotiated_price_per_kg !== null ? (
                    <>
                      <p className="font-semibold text-amber-800">
                        {formatKg(offer.negotiated_kg ?? offer.kg)} @{" "}
                        {formatRupiah(offer.negotiated_price_per_kg)}
                      </p>
                      {negoDiff !== null && (
                        <p
                          className={`text-[10px] font-semibold ${
                            negoDiff >= 0 ? "text-emerald-700" : "text-rose-600"
                          }`}
                        >
                          {negoDiff > 0 ? "+" : ""}
                          {formatRupiah(negoDiff)}/kg
                        </p>
                      )}
                    </>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </td>

                <td className="whitespace-nowrap px-2.5 py-3">
                  <div className="flex flex-col items-start gap-1">
                    <StatusBadge value={offer.status} label={STATUS_LABELS[offer.status]} />
                    {countdown && (
                      <span
                        className={`font-mono text-[10px] font-semibold tabular-nums ${
                          countdown === "Kedaluwarsa" ? "text-rose-600" : "text-slate-500"
                        }`}
                      >
                        {countdown}
                      </span>
                    )}
                  </div>
                </td>

                <td className="whitespace-nowrap px-3 py-3 text-right">
                  {offer.status === "negotiating" ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={busyId === offer.id}
                        onClick={() => onRequestDecision(offer, "accept")}
                        className="rounded-lg bg-emerald-600 px-2 py-1 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                      >
                        Setujui
                      </button>
                      <button
                        type="button"
                        disabled={busyId === offer.id}
                        onClick={() => onRequestDecision(offer, "reject")}
                        className="rounded-lg border border-rose-200 bg-white px-2 py-1 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-60"
                      >
                        Tolak
                      </button>
                    </div>
                  ) : offer.status === "rejected" || offer.status === "expired" ? (
                    alreadyRedistributed ? (
                      <span
                        title={`Dialihkan ke penawaran ${shortCode(offer.redistributed_offer_id!)}`}
                        className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600"
                      >
                        Dialihkan {shortCode(offer.redistributed_offer_id!)}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === `redist:${offer.id}`}
                        onClick={() => onRequestRedistribute(offer)}
                        className="inline-flex items-center gap-1 rounded-lg border border-ocean-200 bg-ocean-50 px-2.5 py-1 text-xs font-semibold text-ocean-800 transition hover:bg-ocean-100 disabled:opacity-60"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Alihkan
                      </button>
                    )
                  ) : (
                    <span className="text-xs text-slate-400">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
