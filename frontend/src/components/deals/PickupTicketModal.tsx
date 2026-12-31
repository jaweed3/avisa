import { Check, Clock, Copy, MapPin, Printer, Ticket, X } from "lucide-react";
import { useEffect, useState } from "react";
import {
  dealTicketCode,
  formatDateTimeWib,
  formatKg,
  formatRupiah,
  shortCode,
} from "../../lib/format";
import type { DealRecord } from "../../types/api";
import { BrandLogo } from "../ui/BrandLogo";
import { StatusBadge } from "../ui/StatusBadge";
import { dealOutstanding } from "../../lib/deals";

interface PickupTicketModalProps {
  deal: DealRecord;
  partnerName: string;
  onClose: () => void;
}

const STATUS_LABEL: Record<DealRecord["status"], string> = {
  locked: "Siap Diambil",
  settled: "Selesai",
  cancelled: "Dibatalkan",
};

export function PickupTicketModal({ deal, partnerName, onClose }: PickupTicketModalProps) {
  const [copied, setCopied] = useState(false);
  const ticketCode = dealTicketCode(deal);
  const outstanding = dealOutstanding(deal);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(ticketCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard bisa diblokir pada konteks non-HTTPS; abaikan diam-diam.
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ocean-900/75 p-4 backdrop-blur-xs print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label={`Tiket Bukti Hak Ambil ${ticketCode}`}
    >
      <button
        type="button"
        aria-label="Tutup tiket"
        className="fixed inset-0 cursor-default print:hidden"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-ocean-200/40 bg-white shadow-2xl print:max-w-none print:rounded-none print:border-slate-300 print:shadow-none">
        {/* Ocean Navy Ticket Header */}
        <div className="bg-gradient-to-br from-ocean-800 via-ocean-900 to-[#03142a] px-6 py-5 text-white">
          <div className="flex items-start justify-between gap-3">
            <BrandLogo variant="white" size="sm" subtitle="Bukti Hak Ambil TPI" />
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="rounded-lg p-1 text-ocean-200 transition hover:bg-white/10 hover:text-white print:hidden"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-5 flex items-center justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-teal-bright">
                <Ticket className="h-3.5 w-3.5" />
                Kode Tiket Pengambilan
              </p>
              <p className="mt-1 font-mono text-3xl font-extrabold tracking-[0.08em] text-white">
                {ticketCode}
              </p>
            </div>
            <StatusBadge value={deal.status} label={STATUS_LABEL[deal.status]} />
          </div>
        </div>

        {/* Dashed tear-line divider */}
        <div className="relative border-b-2 border-dashed border-slate-200 bg-slate-50 px-6 py-2.5">
          <span className="absolute -left-2.5 -top-2.5 h-5 w-5 rounded-full bg-ocean-900/75 print:hidden" />
          <span className="absolute -right-2.5 -top-2.5 h-5 w-5 rounded-full bg-ocean-900/75 print:hidden" />
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
            <span>
              ID Transaksi: <strong className="font-mono">{shortCode(deal.id)}</strong>
            </span>
            <span className="tabular-nums">{formatDateTimeWib(deal.created_at)}</span>
          </div>
        </div>

        {/* Ticket Body */}
        <div className="space-y-4 px-6 py-5">
          <div className="flex items-center gap-3">
            {deal.photo_url && (
              <img
                src={deal.photo_url}
                alt={deal.species ? `Foto ${deal.species}` : "Foto tangkapan"}
                className="h-14 w-16 shrink-0 rounded-xl border border-slate-200 object-cover"
              />
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Penerima Hak Ambil
              </p>
              <p className="truncate font-display text-lg font-bold text-ocean-900">
                {partnerName}
              </p>
              {deal.species && (
                <p className="text-xs font-medium capitalize text-ocean-700">
                  {deal.species}
                  {deal.grade ? ` · Grade ${deal.grade}` : ""}
                </p>
              )}
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 text-sm">
            <div>
              <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Berat Deal
              </dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-slate-900">
                {formatKg(deal.kg)}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Timbang Aktual
              </dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-slate-900">
                {deal.actual_kg !== null ? formatKg(deal.actual_kg) : "Menunggu timbang"}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Harga Final / kg
              </dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-ocean-800">
                {formatRupiah(deal.price_per_kg)}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Total Tercatat
              </dt>
              <dd className="mt-0.5 font-bold tabular-nums text-slate-900">
                {formatRupiah(deal.receivable)}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Sudah Dibayar
              </dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-emerald-700">
                {formatRupiah(deal.paid_amount)}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Sisa Tagihan
              </dt>
              <dd
                className={`mt-0.5 font-semibold tabular-nums ${
                  outstanding > 0 ? "text-rose-700" : "text-slate-600"
                }`}
              >
                {formatRupiah(outstanding)}
              </dd>
            </div>
          </dl>

          <div className="space-y-1.5 text-xs text-slate-600">
            <p className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-lagoon-teal" />
              <span>{deal.pickup_location ?? "Dermaga TPI · Loket Penimbangan 1"}</span>
            </p>
            {deal.pickup_deadline_at && (
              <p className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  Batas ambil: <strong>{formatDateTimeWib(deal.pickup_deadline_at)} WIB</strong>
                </span>
              </p>
            )}
          </div>

          <p className="rounded-xl border border-ocean-100 bg-ocean-50/70 px-3 py-2 text-[11px] leading-snug text-ocean-900">
            Pembayaran diselesaikan langsung di loket TPI; tiket ini adalah bukti hak ambil yang
            tercatat di sistem Avisa.
          </p>

          <div className="flex gap-2 pt-1 print:hidden">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-ocean-600 px-3.5 py-2.5 text-xs font-semibold text-white transition hover:bg-ocean-700"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Kode Tersalin!" : "Salin Kode"}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Printer className="h-4 w-4" />
              Cetak
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
