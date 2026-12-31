import { Ticket } from "lucide-react";
import { useState } from "react";
import { dealTicketCode, formatKg, formatRupiah, shortCode } from "../../lib/format";
import type { DealRecord } from "../../types/api";
import { StatusBadge } from "../ui/StatusBadge";

interface DealCardProps {
  deal: DealRecord;
  partnerName: string;
  busy: boolean;
  onSettle: (dealId: string, actualKg: number, paidAmount: number) => void;
  onViewTicket: (deal: DealRecord) => void;
}

export function DealCard({ deal, partnerName, busy, onSettle, onViewTicket }: DealCardProps) {
  const [actualKg, setActualKg] = useState(String(deal.kg));
  const [paidAmount, setPaidAmount] = useState(String(deal.receivable));
  const outstanding = Math.max(0, deal.receivable - deal.paid_amount);
  const ticketCode = dealTicketCode(deal);

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-lg border border-ocean-200 bg-ocean-50 px-2 py-0.5 font-mono text-xs font-bold text-ocean-800">
              <Ticket className="h-3 w-3 text-lagoon-teal" />
              {ticketCode}
            </span>
            <span className="font-mono text-xs font-semibold text-slate-500">
              {shortCode(deal.id)}
            </span>
            <StatusBadge value={deal.status} />
          </div>
          <p className="mt-1.5 text-base font-semibold text-slate-900">
            {partnerName}
            {deal.species && (
              <span className="ml-2 text-xs font-medium capitalize text-ocean-700">
                · {deal.species}
                {deal.grade ? ` (Grade ${deal.grade})` : ""}
              </span>
            )}
          </p>
          <p className="text-sm tabular-nums text-slate-600">
            Deal {formatKg(deal.kg)} @ {formatRupiah(deal.price_per_kg)} · Piutang{" "}
            {formatRupiah(deal.receivable)} · Sisa {formatRupiah(outstanding)}
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <button
            type="button"
            onClick={() => onViewTicket(deal)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-ocean-200 bg-ocean-50 px-3 py-2 text-xs font-semibold text-ocean-800 transition hover:bg-ocean-100"
          >
            <Ticket className="h-3.5 w-3.5" />
            Lihat Tiket
          </button>

          {deal.status === "locked" ? (
            <>
              <div>
                <label className="block text-xs text-slate-600">Timbang Aktual (kg)</label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  value={actualKg}
                  onChange={(e) => setActualKg(e.target.value)}
                  className="mt-1 w-28 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600">Dibayar (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                  className="mt-1 w-36 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums"
                />
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => onSettle(deal.id, Number(actualKg), Number(paidAmount))}
                className="rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {busy ? "Menyimpan..." : "Settle"}
              </button>
            </>
          ) : (
            <div className="pl-2 text-right text-xs tabular-nums text-slate-600">
              <p>Aktual: {deal.actual_kg !== null ? formatKg(deal.actual_kg) : "—"}</p>
              <p>Dibayar: {formatRupiah(deal.paid_amount)}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
