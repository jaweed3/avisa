import { ArrowDownRight, Trash2 } from "lucide-react";
import { formatKg, shortCode } from "../../lib/format";
import type { SupplyItem } from "../../types/api";
import { ConfirmDialog } from "../ui/ConfirmDialog";

interface ConfirmDialogProps {
  item: SupplyItem;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function DowngradeBatchDialog({ item, busy, onClose, onConfirm }: ConfirmDialogProps) {
  return (
    <ConfirmDialog
      ariaLabel="Konfirmasi Turun Grade"
      tone="amber"
      icon={<ArrowDownRight className="h-5 w-5" />}
      title="Turunkan Grade A ke B?"
      busy={busy}
      busyLabel="Memproses..."
      confirmLabel="Ya, Turunkan ke Grade B"
      onClose={onClose}
      onConfirm={onConfirm}
    >
      <p className="mt-1.5 text-sm text-slate-600">
        Batch{" "}
        <strong className="capitalize text-slate-900">
          {item.batch.species} ({shortCode(item.batch.id)})
        </strong>{" "}
        seberat <strong>{formatKg(item.batch.kg)}</strong> akan diturunkan ke{" "}
        <strong>Grade B</strong>.
      </p>

      <ul className="mt-4 space-y-1.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
        <li>• Penawaran aktif (menunggu / nego) untuk batch ini otomatis kedaluwarsa.</li>
        <li>• Sisa stok langsung siap dialihkan ke mitra pengolah / UMKM Grade B.</li>
        <li>• Keputusan penurunan grade dicatat sebagai aksi manusia (bukan LLM).</li>
      </ul>
    </ConfirmDialog>
  );
}

export function DeleteBatchDialog({ item, busy, onClose, onConfirm }: ConfirmDialogProps) {
  return (
    <ConfirmDialog
      ariaLabel="Konfirmasi Hapus Batch"
      tone="rose"
      icon={<Trash2 className="h-5 w-5" />}
      title="Hapus Batch Stok?"
      busy={busy}
      busyLabel="Menghapus..."
      confirmLabel="Hapus Batch"
      onClose={onClose}
      onConfirm={onConfirm}
    >
      <p className="mt-1.5 text-sm text-slate-600">
        Batch{" "}
        <strong className="capitalize text-slate-900">
          {item.batch.species} ({shortCode(item.batch.id)})
        </strong>{" "}
        seberat <strong>{formatKg(item.batch.kg)}</strong> akan dihapus dari papan stok hari ini.
      </p>
    </ConfirmDialog>
  );
}
