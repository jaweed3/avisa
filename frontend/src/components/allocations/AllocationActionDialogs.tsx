import { AlertTriangle, CheckCircle2, ShieldCheck, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { formatKg, formatRupiah, shortCode } from "../../lib/format";
import type { AllocationDetail } from "../../types/api";

interface AllocationDialogProps {
  allocation: AllocationDetail;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function ApproveAllocationDialog({
  allocation,
  busy,
  onClose,
  onConfirm,
}: AllocationDialogProps) {
  const [ackFloor, setAckFloor] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const totalKg = allocation.items.reduce((sum, l) => sum + l.kg, 0);
  const totalValue = allocation.items.reduce(
    (sum, l) => sum + Math.round(l.kg * l.price_per_kg),
    0,
  );
  const belowFloorLines = allocation.items.filter((l) => l.price_per_kg < l.tengkulak_price);
  const needsAck = belowFloorLines.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ocean-900/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Konfirmasi Approval Gate"
    >
      <button
        type="button"
        aria-label="Tutup dialog"
        className="fixed inset-0 cursor-default"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-lg overflow-hidden rounded-3xl border border-emerald-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
            <ShieldCheck className="h-5 w-5" />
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
          Setujui &amp; Kirim Penawaran ({shortCode(allocation.id)})?
        </h2>
        <p className="mt-1.5 text-sm text-slate-600">
          Approval Gate akan menerbitkan <strong>{allocation.items.length} penawaran resmi</strong>{" "}
          ke mitra terkait. Setelah dikirim, draft tidak dapat direvisi ulang.
        </p>

        <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-center">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Baris
            </p>
            <p className="mt-0.5 font-display text-base font-bold tabular-nums text-ocean-900">
              {allocation.items.length}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Total Berat
            </p>
            <p className="mt-0.5 font-display text-base font-bold tabular-nums text-ocean-900">
              {formatKg(totalKg)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Est. Nilai
            </p>
            <p className="mt-0.5 font-display text-base font-bold tabular-nums text-emerald-700">
              {formatRupiah(totalValue)}
            </p>
          </div>
        </div>

        <ul className="mt-3 max-h-36 space-y-1.5 overflow-y-auto rounded-2xl border border-slate-100 bg-white px-3 py-2 text-xs text-slate-700">
          {allocation.items.map((line) => (
            <li key={line.id} className="flex items-center justify-between gap-2 tabular-nums">
              <span className="truncate">
                <strong className="text-slate-900">{line.partner_name}</strong> ·{" "}
                <span className="capitalize">{line.species ?? shortCode(line.batch_id)}</span>
              </span>
              <span className="shrink-0 font-medium text-slate-600">
                {formatKg(line.kg)} @ {formatRupiah(line.price_per_kg)}
              </span>
            </li>
          ))}
        </ul>

        {needsAck && (
          <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900">
            <p className="flex items-center gap-1.5 font-semibold text-rose-800">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Ada {belowFloorLines.length} baris dengan harga di bawah harga tengkulak
            </p>
            <ul className="mt-1.5 space-y-0.5 pl-5 text-[11px] tabular-nums">
              {belowFloorLines.map((l) => (
                <li key={l.id}>
                  • {l.partner_name}: {formatRupiah(l.price_per_kg)} (tengkulak{" "}
                  {formatRupiah(l.tengkulak_price)})
                </li>
              ))}
            </ul>
            <label className="mt-2.5 flex cursor-pointer items-start gap-2 font-medium text-rose-900">
              <input
                type="checkbox"
                checked={ackFloor}
                onChange={(e) => setAckFloor(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-rose-600"
              />
              <span>
                Saya memahami harga tersebut di bawah patokan tengkulak dan tetap menyetujui
                pengiriman penawaran ini.
              </span>
            </label>
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy || (needsAck && !ackFloor)}
            onClick={onConfirm}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Mengirim..." : "Ya, Kirim Penawaran"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function DeleteDraftDialog({ allocation, busy, onClose, onConfirm }: AllocationDialogProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const totalKg = allocation.items.reduce((sum, l) => sum + l.kg, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ocean-900/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Konfirmasi Hapus Draft Alokasi"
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
            <Trash2 className="h-5 w-5" />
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
          Hapus Draft Alokasi ({shortCode(allocation.id)})?
        </h2>
        <p className="mt-1.5 text-sm text-slate-600">
          Draft berisi <strong>{allocation.items.length} baris</strong> (total{" "}
          <strong>{formatKg(totalKg)}</strong>) akan dibatalkan. Stok batch dan kapasitas mitra yang
          terikat draft ini akan langsung dikembalikan ke daftar siap alokasi.
        </p>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
          >
            {busy ? "Menghapus..." : "Hapus Draft"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function CompleteAllocationDialog({
  allocation,
  busy,
  onClose,
  onConfirm,
}: AllocationDialogProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const totalKg = allocation.items.reduce((sum, l) => sum + l.kg, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ocean-900/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Konfirmasi Tandai Alokasi Selesai"
    >
      <button
        type="button"
        aria-label="Tutup dialog"
        className="fixed inset-0 cursor-default"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-emerald-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
            <CheckCircle2 className="h-5 w-5" />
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
          Tandai Alokasi Selesai ({shortCode(allocation.id)})?
        </h2>
        <p className="mt-1.5 text-sm text-slate-600">
          Rencana berisi <strong>{allocation.items.length} baris</strong> (total{" "}
          <strong>{formatKg(totalKg)}</strong>) akan dipindahkan ke tab <strong>Selesai</strong>{" "}
          sebagai arsip. Pastikan seluruh penawaran dan serah terima sudah selesai atau tertangani
          di menu Penawaran &amp; Transaksi.
        </p>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {busy ? "Menyimpan..." : "Ya, Tandai Selesai"}
          </button>
        </div>
      </div>
    </div>
  );
}
