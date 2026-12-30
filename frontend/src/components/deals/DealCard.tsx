import { useState } from "react";
import { formatKg, formatRupiah, shortCode } from "../../lib/format";
import type { DealRecord } from "../../types/api";
import { StatusBadge } from "../ui/StatusBadge";

interface DealCardProps {
  deal: DealRecord;
  partnerName: string;
  busy: boolean;
  onSettle: (dealId: string, actualKg: number, paidAmount: number) => void;
}

export function DealCard({ deal, partnerName, busy, onSettle }: DealCardProps) {
  const [actualKg, setActualKg] = useState(String(deal.kg));
  const [paidAmount, setPaidAmount] = useState(String(deal.receivable));
  const outstanding = Math.max(0, deal.receivable - deal.paid_amount);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-slate-600">
              {shortCode(deal.id)}
            </span>
            <StatusBadge value={deal.status} />
          </div>
          <p className="mt-1 text-base font-semibold text-slate-900">{partnerName}</p>
          <p className="text-sm text-slate-600">
            Deal {formatKg(deal.kg)} @ {formatRupiah(deal.price_per_kg)} · Piutang{" "}
            {formatRupiah(deal.receivable)} · Sisa {formatRupiah(outstanding)}
          </p>
        </div>

        {deal.status === "locked" ? (
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="block text-xs text-slate-600">Timbang Aktual (kg)</label>
              <input
                type="number"
                step="0.5"
                min={0}
                value={actualKg}
                onChange={(e) => setActualKg(e.target.value)}
                className="mt-1 w-28 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600">Dibayar (Rp)</label>
              <input
                type="number"
                min={0}
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                className="mt-1 w-36 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
              />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => onSettle(deal.id, Number(actualKg), Number(paidAmount))}
              className="rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {busy ? "Menyimpan..." : "Settle"}
            </button>
          </div>
        ) : (
          <div className="text-right text-xs text-slate-600">
            <p>Aktual: {deal.actual_kg !== null ? formatKg(deal.actual_kg) : "—"}</p>
            <p>Dibayar: {formatRupiah(deal.paid_amount)}</p>
          </div>
        )}
      </div>
    </div>
  );
}
