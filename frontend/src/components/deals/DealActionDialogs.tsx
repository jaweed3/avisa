import { AlertTriangle, CheckCircle2, Wallet, X, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { dealTicketCode, formatKg, formatRupiah, shortCode } from "../../lib/format";
import type { DealRecord } from "../../types/api";
import { dealOutstanding } from "../../lib/deals";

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
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const receivable = actualKg === 0 ? 0 : Math.round(actualKg * deal.price_per_kg);
  const effectivePaid = actualKg === 0 ? 0 : Math.round(paidAmount);
  const remaining = Math.max(0, receivable - effectivePaid);
  const isZeroPickup = actualKg === 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ocean-900/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Konfirmasi Settlement Transaksi"
    >
      <button
        type="button"
        aria-label="Tutup dialog"
        className="fixed inset-0 cursor-default"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-emerald-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <span
            className={`flex h-10 w-10 items-center justify-center rounded-2xl ${
              isZeroPickup ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"
            }`}
          >
            {isZeroPickup ? (
              <AlertTriangle className="h-5 w-5" />
            ) : (
              <CheckCircle2 className="h-5 w-5" />
            )}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <h2 className="mt-4 font-display text-lg font-bold text-ocean-900">
          {isZeroPickup ? "Tutup Sebagai Batal Ambil (0 kg)?" : "Selesaikan Serah Terima & Bayar?"}
        </h2>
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

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {busy ? "Menyimpan..." : isZeroPickup ? "Ya, Tutup 0 kg" : "Ya, Simpan Settlement"}
          </button>
        </div>
      </div>
    </div>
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ocean-900/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Konfirmasi Batalkan Transaksi"
    >
      <button
        type="button"
        aria-label="Tutup dialog"
        className="fixed inset-0 cursor-default"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-rose-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
            <XCircle className="h-5 w-5" />
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <h2 className="mt-4 font-display text-lg font-bold text-ocean-900">
          Batalkan Transaksi ({dealTicketCode(deal)})?
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Deal <strong>{partnerName}</strong> ({formatKg(deal.kg)} · {formatRupiah(deal.receivable)}
          ) akan dibatalkan. Stok batch dan kapasitas mitra otomatis dikoreksi kembali.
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

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Kembali
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onConfirm(reason)}
            className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
          >
            {busy ? "Membatalkan..." : "Ya, Batalkan Deal"}
          </button>
        </div>
      </div>
    </div>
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const amountNum = Math.round(Number(amountInput));
  const errorMsg =
    !Number.isFinite(amountNum) || amountNum <= 0
      ? "Nominal pembayaran harus > Rp 0."
      : amountNum > outstanding
        ? `Nominal melebihi sisa piutang (${formatRupiah(outstanding)}).`
        : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ocean-900/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Catat Pelunasan Piutang"
    >
      <button
        type="button"
        aria-label="Tutup dialog"
        className="fixed inset-0 cursor-default"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-ocean-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-ocean-100 text-ocean-700">
            <Wallet className="h-5 w-5" />
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <h2 className="mt-4 font-display text-lg font-bold text-ocean-900">
          Catat Pelunasan Piutang ({dealTicketCode(deal)})
        </h2>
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

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy || Boolean(errorMsg)}
            onClick={() => {
              if (!errorMsg) onConfirm(amountNum);
            }}
            className="rounded-xl bg-ocean-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-ocean-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Menyimpan..." : "Simpan Pembayaran"}
          </button>
        </div>
      </div>
    </div>
  );
}
