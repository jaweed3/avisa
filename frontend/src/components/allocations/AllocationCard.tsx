import { Pencil, ShieldCheck, X } from "lucide-react";
import { formatDateTimeWib, formatKg, formatRupiah, shortCode } from "../../lib/format";
import type { AllocationDetail } from "../../types/api";
import { StatusBadge } from "../ui/StatusBadge";

export type LineEditMap = Record<string, { kg: string; price_per_kg: string }>;

interface AllocationCardProps {
  allocation: AllocationDetail;
  isEditing: boolean;
  lineEdits: LineEditMap;
  busyId: string | null;
  onStartEdit: (allocationId: string) => void;
  onCancelEdit: () => void;
  onChangeLineEdit: (lineId: string, field: "kg" | "price_per_kg", value: string) => void;
  onSaveRevision: (allocationId: string) => void;
  onApprove: (allocationId: string) => void;
}

export function AllocationCard({
  allocation,
  isEditing,
  lineEdits,
  busyId,
  onStartEdit,
  onCancelEdit,
  onChangeLineEdit,
  onSaveRevision,
  onApprove,
}: AllocationCardProps) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3">
        <div className="flex items-center gap-3">
          <span className="font-mono text-sm font-semibold text-slate-800">
            {shortCode(allocation.id)}
          </span>
          <StatusBadge value={allocation.status} />
          <span className="text-xs text-slate-500">{formatDateTimeWib(allocation.created_at)}</span>
        </div>
        {allocation.status === "draft" ? (
          <div className="flex flex-wrap items-center gap-2">
            {isEditing ? (
              <>
                <button
                  type="button"
                  disabled={busyId === `revise:${allocation.id}`}
                  onClick={() => onSaveRevision(allocation.id)}
                  className="rounded-lg bg-ocean-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-ocean-700 disabled:opacity-60"
                >
                  Simpan Revisi
                </button>
                <button
                  type="button"
                  onClick={onCancelEdit}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                  Batal
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onStartEdit(allocation.id)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Pencil className="h-3.5 w-3.5" />
                Revisi Draft
              </button>
            )}
            <button
              type="button"
              disabled={busyId === allocation.id || isEditing}
              onClick={() => onApprove(allocation.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" />
              {busyId === allocation.id ? "Menyetujui..." : "Setujui & Kirim Penawaran"}
            </button>
          </div>
        ) : (
          <span className="text-xs font-medium text-emerald-700">
            Disetujui {allocation.approved_at ? formatDateTimeWib(allocation.approved_at) : ""}
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-2.5">Mitra</th>
              <th className="px-5 py-2.5">Ikan</th>
              <th className="px-5 py-2.5">Berat</th>
              <th className="px-5 py-2.5">Harga Tawaran</th>
              <th className="px-5 py-2.5">Harga Kemarin</th>
              <th className="px-5 py-2.5">Harga Tengkulak</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {allocation.items.map((line) => (
              <tr key={line.id}>
                <td className="px-5 py-3 font-medium text-slate-900">{line.partner_name}</td>
                <td className="px-5 py-3 capitalize text-slate-700">
                  {line.species ?? shortCode(line.batch_id)}
                  {line.grade ? ` (Grade ${line.grade})` : ""}
                </td>
                <td className="px-5 py-3">
                  {isEditing ? (
                    <input
                      type="number"
                      step="0.5"
                      min={0.5}
                      value={lineEdits[line.id]?.kg ?? String(line.kg)}
                      onChange={(e) => onChangeLineEdit(line.id, "kg", e.target.value)}
                      className="w-24 rounded-md border border-slate-300 px-2 py-1 text-sm"
                    />
                  ) : (
                    formatKg(line.kg)
                  )}
                </td>
                <td className="px-5 py-3 font-semibold text-ocean-800">
                  {isEditing ? (
                    <input
                      type="number"
                      min={1000}
                      value={lineEdits[line.id]?.price_per_kg ?? String(line.price_per_kg)}
                      onChange={(e) => onChangeLineEdit(line.id, "price_per_kg", e.target.value)}
                      className="w-28 rounded-md border border-slate-300 px-2 py-1 text-sm"
                    />
                  ) : (
                    formatRupiah(line.price_per_kg)
                  )}
                </td>
                <td className="px-5 py-3 text-slate-600">{formatRupiah(line.yesterday_price)}</td>
                <td className="px-5 py-3 text-slate-600">{formatRupiah(line.tengkulak_price)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
