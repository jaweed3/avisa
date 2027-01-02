import { Ticket, Wallet, X } from "lucide-react";
import { useState } from "react";
import { dealOutstanding, dealOverdueDays, dealPaymentStatus } from "../../lib/deals";
import { dealTicketCode, formatKg, formatRupiah, shortCode } from "../../lib/format";
import type { DealRecord } from "../../types/api";
import { StatusBadge } from "../ui/StatusBadge";

interface DealCardProps {
  deal: DealRecord;
  partnerName: string;
  busy: boolean;
  onRequestSettle: (deal: DealRecord, actualKg: number, paidAmount: number) => void;
  onRequestCancel: (deal: DealRecord) => void;
  onRequestPay: (deal: DealRecord) => void;
  onViewTicket: (deal: DealRecord) => void;
}

export function DealCard({
  deal,
  partnerName,
  busy,
  onRequestSettle,
  onRequestCancel,
  onRequestPay,
  onViewTicket,
}: DealCardProps) {
  const [actualKg, setActualKg] = useState(String(deal.kg));
  const [paidAmount, setPaidAmount] = useState(String(deal.receivable));
  const outstanding = dealOutstanding(deal);
  const paymentStatus = dealPaymentStatus(deal);
  const overdueDays = dealOverdueDays(deal);
  const ticketCode = dealTicketCode(deal);

  const actualKgNum = Number(actualKg);
  const validKg = Number.isFinite(actualKgNum) && actualKgNum >= 0;
  const computedReceivable = validKg
    ? actualKgNum === 0
      ? 0
      : Math.round(actualKgNum * deal.price_per_kg)
    : deal.receivable;
  const paidAmountNum = Number(paidAmount);
  const effectivePaid = validKg && actualKgNum === 0 ? 0 : Math.round(paidAmountNum);
  const inputError = !validKg
    ? "Berat harus >= 0 kg."
    : !Number.isFinite(paidAmountNum) || paidAmountNum < 0
      ? "Nominal dibayar harus >= Rp 0."
      : effectivePaid > computedReceivable
        ? `Melebihi tagihan (${formatRupiah(computedReceivable)}).`
        : null;

  const badgeValue = deal.status === "settled" && outstanding > 0 ? "negotiating" : deal.status;
  const badgeLabel =
    deal.status === "locked"
      ? "Terkunci"
      : deal.status === "cancelled"
        ? "Dibatalkan"
        : deal.actual_kg === 0
          ? "Batal Ambil (0 kg)"
          : outstanding > 0
            ? "Sisa Piutang"
            : "Lunas";

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-ocean-200 bg-ocean-50 px-2 py-0.5 font-mono text-xs font-bold text-ocean-800">
              <Ticket className="h-3 w-3 text-lagoon-teal" />
              {ticketCode}
            </span>
            <span className="font-mono text-xs font-semibold text-slate-400">
              {shortCode(deal.id)}
            </span>
            <StatusBadge value={badgeValue} label={badgeLabel} />
            {paymentStatus === "overdue" && (
              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-800">
                Menunggak{overdueDays > 0 ? ` · ${overdueDays} hari` : ""}
              </span>
            )}
          </div>
          <p className="mt-1.5 font-display text-base font-bold text-ocean-900">
            {partnerName}
            {deal.species && (
              <span className="ml-2 font-sans text-xs font-semibold capitalize text-ocean-700">
                · {deal.species}
                {deal.grade ? ` (Grade ${deal.grade})` : ""}
              </span>
            )}
          </p>
          <p className="mt-0.5 text-xs tabular-nums text-slate-600 sm:text-sm">
            Deal {formatKg(deal.kg)} @ {formatRupiah(deal.price_per_kg)} · Tagihan{" "}
            <strong className="text-slate-900">{formatRupiah(deal.receivable)}</strong>
            {deal.status !== "cancelled" && (
              <>
                {" "}
                · Sisa{" "}
                <strong className={outstanding > 0 ? "text-amber-700" : "text-emerald-700"}>
                  {formatRupiah(outstanding)}
                </strong>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <button
            type="button"
            onClick={() => onViewTicket(deal)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-ocean-200 bg-ocean-50 px-3 py-2 text-xs font-semibold text-ocean-800 transition hover:bg-ocean-100"
          >
            <Ticket className="h-3.5 w-3.5" />
            Lihat Tiket
          </button>

          {deal.status === "locked" ? (
            <>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">
                  Timbang Aktual (kg)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  value={actualKg}
                  onChange={(e) => {
                    const nextStr = e.target.value;
                    setActualKg(nextStr);
                    const n = Number(nextStr);
                    if (nextStr.trim() !== "" && Number.isFinite(n) && n === 0) {
                      setPaidAmount("0");
                    }
                  }}
                  className="mt-1 w-24 rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs tabular-nums focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold text-slate-600">Dibayar (Rp)</label>
                  <button
                    type="button"
                    onClick={() => setPaidAmount(String(computedReceivable))}
                    className="text-[10px] font-semibold text-ocean-700 hover:underline"
                  >
                    Isi Lunas
                  </button>
                </div>
                <input
                  type="number"
                  min={0}
                  disabled={validKg && actualKgNum === 0}
                  value={validKg && actualKgNum === 0 ? "0" : paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                  className="mt-1 w-32 rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs tabular-nums focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100 disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => onRequestCancel(deal)}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-60"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2.4} />
                Batalkan
              </button>
              <button
                type="button"
                disabled={busy || Boolean(inputError)}
                onClick={() => onRequestSettle(deal, actualKgNum, effectivePaid)}
                className="whitespace-nowrap rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? "Menyimpan..." : "Settle"}
              </button>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-3 pl-1">
              <div className="text-right text-xs tabular-nums text-slate-600">
                <p>Aktual: {deal.actual_kg !== null ? formatKg(deal.actual_kg) : "—"}</p>
                <p>Dibayar: {formatRupiah(deal.paid_amount)}</p>
              </div>
              {deal.status === "settled" && outstanding > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onRequestPay(deal)}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-ocean-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-ocean-700 disabled:opacity-60"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  Catat Pelunasan
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {deal.status === "locked" && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] tabular-nums">
          <span className="text-slate-500">
            Tagihan berdasarkan timbang aktual ({validKg ? formatKg(actualKgNum) : "—"}):{" "}
            <strong className="text-ocean-900">{formatRupiah(computedReceivable)}</strong>
            {validKg && actualKgNum === 0 && (
              <span className="ml-2 font-semibold text-amber-700">
                (0 kg akan ditutup sebagai batal ambil)
              </span>
            )}
          </span>
          {inputError && <span className="font-semibold text-rose-700">{inputError}</span>}
        </div>
      )}
    </div>
  );
}
