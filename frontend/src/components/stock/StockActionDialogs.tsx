import { ArrowDownRight, Clock, Trash2, X } from "lucide-react";
import { useEffect } from "react";
import { getDeleteWindowSecondsLeft } from "../../lib/batchDeleteWindow";
import { formatKg, shortCode } from "../../lib/format";
import type { SupplyItem } from "../../types/api";

export interface DeleteBatchTarget {
  id: string;
  species: string;
  kg: number;
  created_at: string;
}

interface ConfirmDialogProps {
  item: SupplyItem;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

interface DeleteBatchDialogProps {
  target: DeleteBatchTarget;
  nowMs: number;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function DowngradeBatchDialog({ item, busy, onClose, onConfirm }: ConfirmDialogProps) {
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
      aria-label="Konfirmasi Turun Grade"
    >
      <button
        type="button"
        aria-label="Tutup dialog"
        className="fixed inset-0 cursor-default"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-amber-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
            <ArrowDownRight className="h-5 w-5" />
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
          Turunkan Grade A → B?
        </h2>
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
            className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-amber-700 disabled:opacity-60"
          >
            {busy ? "Memproses..." : "Ya, Turunkan ke Grade B"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function DeleteBatchDialog({
  target,
  nowMs,
  busy,
  onClose,
  onConfirm,
}: DeleteBatchDialogProps) {
  const secondsLeft = getDeleteWindowSecondsLeft(target.created_at, nowMs);
  const expired = secondsLeft <= 0;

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
      aria-label="Konfirmasi Hapus Batch"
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
          Apakah Anda yakin ingin menghapus?
        </h2>
        <p className="mt-1.5 text-sm text-slate-600">
          Batch{" "}
          <strong className="capitalize text-slate-900">
            {target.species} ({shortCode(target.id)})
          </strong>{" "}
          seberat <strong>{formatKg(target.kg)}</strong> akan dihapus dari papan stok hari ini.
        </p>

        <div
          className={`mt-4 flex items-start gap-2.5 rounded-2xl border p-3.5 text-xs ${
            expired
              ? "border-slate-200 bg-slate-50 text-slate-700"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <Clock
            className={`mt-0.5 h-4 w-4 shrink-0 ${expired ? "text-slate-500" : "text-rose-600"}`}
          />
          {expired ? (
            <p>
              <strong>Batas waktu hapus 1 menit pertama sudah lewat.</strong> Batch ini sekarang
              terkunci — tutup dialog lalu gunakan <strong>Edit</strong> atau{" "}
              <strong>Turun Grade</strong> jika perlu koreksi.
            </p>
          ) : (
            <p>
              Untuk antisipasi salah input, penghapusan hanya bisa dilakukan dalam{" "}
              <strong>1 menit pertama</strong> setelah data masuk.{" "}
              <span className="mt-1 inline-flex items-center rounded-full bg-rose-600 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-white">
                Sisa {secondsLeft} dtk
              </span>
            </p>
          )}
        </div>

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
            disabled={busy || expired}
            onClick={onConfirm}
            className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            {expired ? "Waktu Hapus Habis" : busy ? "Menghapus..." : "Ya, Hapus Batch"}
          </button>
        </div>
      </div>
    </div>
  );
}
