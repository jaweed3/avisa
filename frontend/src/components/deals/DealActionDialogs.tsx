import { AlertTriangle, Check, Wallet, X } from "lucide-react";
import { useState } from "react";
import { dealOutstanding } from "../../lib/deals";
import { dealTicketCode, formatKg, formatRupiah, shortCode } from "../../lib/format";
import type { DealRecord } from "../../types/api";
import { ConfirmDialog } from "../ui/ConfirmDialog";

interface SettleDealDialogProps {
  deal: DealRecord;
  partnerName: string;
  actualKg: number;
  paidAmount: number;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function SettleDealDialog({
  deal,
  partnerName,
  actualKg,
  paidAmount,
  busy,
  onClose,
  onConfirm,
}: SettleDealDialogProps) {
  const receivable = actualKg === 0 ? 0 : Math.round(actualKg * deal.price_per_kg);
  const effectivePaid = actualKg === 0 ? 0 : Math.round(paidAmount);
  const remaining = Math.max(0, receivable - effectivePaid);
  const isZeroPickup = actualKg === 0;

  return (
    <ConfirmDialog
      ariaLabel="Konfirmasi Settlement Transaksi"
      tone={isZeroPickup ? "amber" : "emerald"}
      icon={
        isZeroPickup ? (
          <AlertTriangle className="h-5 w-5" />
        ) : (
          <Check className="h-5 w-5" strokeWidth={2.4} />
        )
      }
      title={
        isZeroPickup ? "Tutup Sebagai Batal Ambil (0 kg)?" : "Selesaikan Serah Terima & Bayar?"
      }
      busy={busy}
      busyLabel="Menyimpan..."
      confirmLabel={isZeroPickup ? "Ya, Tutup 0 kg" : "Ya, Simpan Settlement"}
      onClose={onClose}
      onConfirm={onConfirm}
    >
      <p className="mt-1 text-sm text-slate-600">
        Tiket <strong className="font-mono text-ocean-800">{dealTicketCode(deal)}</strong> ·{" "}
        <strong className="text-slate-900">{partnerName}</strong> (
        <span className="capitalize">{deal.species ?? shortCode(deal.batch_id)}</span>).
      </p>

      <div className="mt-4 space-y-1.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs tabular-nums">
        <div className="flex justify-between text-slate-600">
          <span>Berat deal / Timbang aktual</span>
          <span className="font-semibold text-slate-900">
            {formatKg(deal.kg)} menjadi {formatKg(actualKg)}
          </span>
        </div>
        <div className="flex justify-between text-slate-600">
          <span>Tagihan akhir (@ {formatRupiah(deal.price_per_kg)})</span>
          <span className="font-semibold text-slate-900">{formatRupiah(receivable)}</span>
        </div>
        <div className="flex justify-between text-slate-600">
          <span>Nominal dibayar sekarang</span>
          <span className="font-semibold text-emerald-700">{formatRupiah(effectivePaid)}</span>
        </div>
        <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold">
          <span className="text-slate-700">Sisa piutang</span>
          <span className={remaining > 0 ? "text-amber-700" : "text-emerald-700"}>
            {formatRupiah(remaining)}
          </span>
        </div>
      </div>

      {isZeroPickup ? (
        <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          Berat aktual 0 kg akan menutup transaksi tanpa tagihan dan mengembalikan alokasi stok
          serta kapasitas mitra.
        </p>
      ) : remaining > 0 ? (
        <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          Pembayaran belum penuh. Sisa <strong>{formatRupiah(remaining)}</strong> dicatat sebagai
          piutang dan dapat dilunasi nanti lewat tombol <strong>Catat Pelunasan</strong>.
        </p>
      ) : null}
    </ConfirmDialog>
  );
}

interface CancelDealDialogProps {
  deal: DealRecord;
  partnerName: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

export function CancelDealDialog({
  deal,
  partnerName,
  busy,
  onClose,
  onConfirm,
}: CancelDealDialogProps) {
  const [reason, setReason] = useState("");

  return (
    <ConfirmDialog
      ariaLabel="Konfirmasi Batalkan Transaksi"
      tone="rose"
      icon={<X className="h-5 w-5" strokeWidth={2.4} />}
      title={<>Batalkan Transaksi ({dealTicketCode(deal)})?</>}
      busy={busy}
      busyLabel="Membatalkan..."
      confirmLabel="Ya, Batalkan Deal"
      onClose={onClose}
      onConfirm={() => onConfirm(reason)}
    >
      <p className="mt-1 text-sm text-slate-600">
        Deal <strong>{partnerName}</strong> ({formatKg(deal.kg)} · {formatRupiah(deal.receivable)})
        akan dibatalkan. Stok batch dan kapasitas mitra otomatis dikoreksi kembali.
      </p>

      <div className="mt-4">
        <label className="mb-1 block text-xs font-semibold text-slate-700">
          Alasan Pembatalan (opsional)
        </label>
        <textarea
          rows={2}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Mis. mitra tidak hadir sampai batas waktu ambil"
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
        />
      </div>
    </ConfirmDialog>
  );
}

interface PayOutstandingDialogProps {
  deal: DealRecord;
  partnerName: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: (amount: number) => void;
}

export function PayOutstandingDialog({
  deal,
  partnerName,
  busy,
  onClose,
  onConfirm,
}: PayOutstandingDialogProps) {
  const outstanding = dealOutstanding(deal);
  const [amountInput, setAmountInput] = useState(String(outstanding));

  const amountNum = Math.round(Number(amountInput));
  const errorMsg =
    !Number.isFinite(amountNum) || amountNum <= 0
      ? "Nominal pembayaran harus > Rp 0."
      : amountNum > outstanding
        ? `Nominal melebihi sisa piutang (${formatRupiah(outstanding)}).`
        : null;

  return (
    <ConfirmDialog
      ariaLabel="Catat Pelunasan Piutang"
      tone="ocean"
      icon={<Wallet className="h-5 w-5" />}
      title={<>Catat Pelunasan Piutang ({dealTicketCode(deal)})</>}
      busy={busy}
      busyLabel="Menyimpan..."
      confirmLabel="Simpan Pembayaran"
      confirmDisabled={Boolean(errorMsg)}
      onClose={onClose}
      onConfirm={() => {
        if (!errorMsg) onConfirm(amountNum);
      }}
    >
      <p className="mt-1 text-sm text-slate-600">
        Mitra <strong>{partnerName}</strong> · Tagihan {formatRupiah(deal.receivable)} · Sudah
        dibayar {formatRupiah(deal.paid_amount)}.
      </p>

      <div className="mt-4">
        <div className="mb-1 flex items-center justify-between">
          <label className="text-xs font-semibold text-slate-700">Nominal Pembayaran (Rp)</label>
          <button
            type="button"
            onClick={() => setAmountInput(String(outstanding))}
            className="text-xs font-semibold text-ocean-700 hover:underline"
          >
            Isi Lunas ({formatRupiah(outstanding)})
          </button>
        </div>
        <input
          type="number"
          min={1}
          max={outstanding}
          value={amountInput}
          onChange={(e) => setAmountInput(e.target.value)}
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
        />
        {errorMsg && <p className="mt-1.5 text-xs font-semibold text-rose-700">{errorMsg}</p>}
      </div>
    </ConfirmDialog>
  );
}
