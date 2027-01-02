import { AlertTriangle, Check, ShieldCheck, Trash2 } from "lucide-react";
import { useState } from "react";
import { formatKg, formatRupiah, shortCode } from "../../lib/format";
import type { AllocationDetail } from "../../types/api";
import { ConfirmDialog } from "../ui/ConfirmDialog";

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

  const totalKg = allocation.items.reduce((sum, l) => sum + l.kg, 0);
  const totalValue = allocation.items.reduce(
    (sum, l) => sum + Math.round(l.kg * l.price_per_kg),
    0,
  );
  const belowFloorLines = allocation.items.filter((l) => l.price_per_kg < l.tengkulak_price);
  const needsAck = belowFloorLines.length > 0;

  return (
    <ConfirmDialog
      ariaLabel="Konfirmasi Approval Gate"
      tone="emerald"
      size="lg"
      icon={<ShieldCheck className="h-5 w-5" />}
      title={<>Setujui &amp; Kirim Penawaran ({shortCode(allocation.id)})?</>}
      busy={busy}
      busyLabel="Mengirim..."
      confirmLabel="Ya, Kirim Penawaran"
      confirmDisabled={needsAck && !ackFloor}
      onClose={onClose}
      onConfirm={onConfirm}
    >
      <p className="mt-1.5 text-sm text-slate-600">
        Approval Gate akan menerbitkan <strong>{allocation.items.length} penawaran resmi</strong> ke
        mitra terkait. Setelah dikirim, draft tidak dapat direvisi ulang.
      </p>

      <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-center">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Baris</p>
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
    </ConfirmDialog>
  );
}

export function DeleteDraftDialog({ allocation, busy, onClose, onConfirm }: AllocationDialogProps) {
  const totalKg = allocation.items.reduce((sum, l) => sum + l.kg, 0);

  return (
    <ConfirmDialog
      ariaLabel="Konfirmasi Hapus Draft Alokasi"
      tone="rose"
      icon={<Trash2 className="h-5 w-5" />}
      title={<>Hapus Draft Alokasi ({shortCode(allocation.id)})?</>}
      busy={busy}
      busyLabel="Menghapus..."
      confirmLabel="Hapus Draft"
      onClose={onClose}
      onConfirm={onConfirm}
    >
      <p className="mt-1.5 text-sm text-slate-600">
        Draft berisi <strong>{allocation.items.length} baris</strong> (total{" "}
        <strong>{formatKg(totalKg)}</strong>) akan dibatalkan. Stok batch dan kapasitas mitra yang
        terikat draft ini akan langsung dikembalikan ke daftar siap alokasi.
      </p>
    </ConfirmDialog>
  );
}

export function CompleteAllocationDialog({
  allocation,
  busy,
  onClose,
  onConfirm,
}: AllocationDialogProps) {
  const totalKg = allocation.items.reduce((sum, l) => sum + l.kg, 0);

  return (
    <ConfirmDialog
      ariaLabel="Konfirmasi Tandai Alokasi Selesai"
      tone="emerald"
      icon={<Check className="h-5 w-5" strokeWidth={2.4} />}
      title={<>Tandai Alokasi Selesai ({shortCode(allocation.id)})?</>}
      busy={busy}
      busyLabel="Menyimpan..."
      confirmLabel="Ya, Tandai Selesai"
      onClose={onClose}
      onConfirm={onConfirm}
    >
      <p className="mt-1.5 text-sm text-slate-600">
        Rencana berisi <strong>{allocation.items.length} baris</strong> (total{" "}
        <strong>{formatKg(totalKg)}</strong>) akan dipindahkan ke tab <strong>Selesai</strong>{" "}
        sebagai arsip. Pastikan seluruh penawaran dan serah terima sudah selesai atau tertangani di
        menu Penawaran &amp; Transaksi.
      </p>
    </ConfirmDialog>
  );
}
