import { RotateCcw } from "lucide-react";
import { formatCountdown, formatKg, formatRupiah, shortCode } from "../../lib/format";
import type { OfferRecord } from "../../types/api";
import { StatusBadge } from "../ui/StatusBadge";

interface OffersTableProps {
  offers: OfferRecord[];
  nowMs: number;
  busyId: string | null;
  getPartnerName: (partnerId: string) => string;
  onDecision: (offerId: string, action: "accept" | "reject") => void;
  onRedistribute: (offerId: string) => void;
}

export function OffersTable({
  offers,
  nowMs,
  busyId,
  getPartnerName,
  onDecision,
  onRedistribute,
}: OffersTableProps) {
  return (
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
              <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                {shortCode(offer.id)}
              </td>
              <td className="px-4 py-3 font-medium text-slate-900">
                {getPartnerName(offer.partner_id)}
              </td>
              <td className="px-4 py-3 tabular-nums">
                {formatKg(offer.kg)} · {formatRupiah(offer.price_per_kg)}
              </td>
              <td className="px-4 py-3 tabular-nums text-slate-700">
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
                      onClick={() => onDecision(offer.id, "accept")}
                      className="whitespace-nowrap rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      Setujui Nego
                    </button>
                    <button
                      type="button"
                      disabled={busyId === offer.id}
                      onClick={() => onDecision(offer.id, "reject")}
                      className="whitespace-nowrap rounded-md border border-rose-300 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                    >
                      Tolak &amp; Alihkan
                    </button>
                  </div>
                ) : offer.status === "rejected" || offer.status === "expired" ? (
                  <button
                    type="button"
                    disabled={busyId === `redist:${offer.id}`}
                    onClick={() => onRedistribute(offer.id)}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-ocean-300 bg-ocean-50 px-2.5 py-1 text-xs font-medium text-ocean-800 hover:bg-ocean-100 disabled:opacity-60"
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
  );
}
