import { AlertTriangle, CheckCircle2, Pencil, ShieldCheck, Trash2, X } from "lucide-react";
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
  onRequestApprove: (allocation: AllocationDetail) => void;
  onRequestComplete: (allocation: AllocationDetail) => void;
  onRequestDelete: (allocation: AllocationDetail) => void;
}

const STATUS_LABEL: Record<AllocationDetail["status"], string> = {
  draft: "Draft",
  approved: "Disetujui",
  done: "Selesai",
};

function formatDelta(diff: number): string {
  const prefix = diff > 0 ? "+" : diff < 0 ? "-" : "±";
  return `${prefix}${formatRupiah(Math.abs(diff))}`;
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
  onRequestApprove,
  onRequestComplete,
  onRequestDelete,
}: AllocationCardProps) {
  const totalKg = allocation.items.reduce((sum, l) => sum + l.kg, 0);
  const totalValue = allocation.items.reduce(
    (sum, l) => sum + Math.round(l.kg * l.price_per_kg),
    0,
  );
  const hasInvalidDraft =
    isEditing &&
    allocation.items.some((line) => {
      const draft = lineEdits[line.id];
      const kg = Number(draft?.kg ?? line.kg);
      const price = Number(draft?.price_per_kg ?? line.price_per_kg);
      return !Number.isFinite(kg) || kg <= 0 || !Number.isFinite(price) || price <= 0;
    });
  const belowFloorCount = allocation.items.filter((line) => {
    const price = isEditing
      ? Number(lineEdits[line.id]?.price_per_kg ?? line.price_per_kg)
      : line.price_per_kg;
    return Number.isFinite(price) && price > 0 && price < line.tengkulak_price;
  }).length;

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-mono text-sm font-bold text-ocean-900">
            {shortCode(allocation.id)}
          </span>
          <StatusBadge value={allocation.status} label={STATUS_LABEL[allocation.status]} />
          <span className="text-xs text-slate-500">{formatDateTimeWib(allocation.created_at)}</span>
          <span className="hidden text-slate-300 sm:inline">•</span>
          <span className="text-xs font-semibold tabular-nums text-slate-700">
            {formatKg(totalKg)} · <span className="text-ocean-800">{formatRupiah(totalValue)}</span>
          </span>
          {belowFloorCount > 0 && (
            <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
              <AlertTriangle className="h-3 w-3" />
              {belowFloorCount} &lt; tengkulak
            </span>
          )}
        </div>

        {allocation.status === "draft" ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {isEditing ? (
              <>
                <button
                  type="button"
                  disabled={busyId === `revise:${allocation.id}` || hasInvalidDraft}
                  onClick={() => onSaveRevision(allocation.id)}
                  className="whitespace-nowrap rounded-xl bg-ocean-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-ocean-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busyId === `revise:${allocation.id}` ? "Menyimpan..." : "Simpan Revisi"}
                </button>
                <button
                  type="button"
                  onClick={onCancelEdit}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  <X className="h-3.5 w-3.5" />
                  Batal
                </button>
              </>
            ) : (
              <>
                {allocation.items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onStartEdit(allocation.id)}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-ocean-800 transition hover:bg-ocean-50"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Revisi Draft
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyId === `delete:${allocation.id}`}
                  onClick={() => onRequestDelete(allocation)}
                  title="Hapus draft alokasi"
                  aria-label="Hapus draft alokasi"
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus
                </button>
              </>
            )}
            <button
              type="button"
              disabled={busyId === allocation.id || isEditing || allocation.items.length === 0}
              onClick={() => onRequestApprove(allocation)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              {busyId === allocation.id ? "Menyetujui..." : "Setujui & Kirim"}
            </button>
          </div>
        ) : allocation.status === "approved" ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-emerald-700">
              Disetujui {allocation.approved_at ? formatDateTimeWib(allocation.approved_at) : ""}
            </span>
            <button
              type="button"
              disabled={busyId === `complete:${allocation.id}`}
              onClick={() => onRequestComplete(allocation)}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {busyId === `complete:${allocation.id}` ? "Menyimpan..." : "Tandai Selesai"}
            </button>
          </div>
        ) : (
          <span className="text-xs font-semibold text-slate-600">
            Selesai {allocation.approved_at ? formatDateTimeWib(allocation.approved_at) : ""}
          </span>
        )}
      </div>

      {hasInvalidDraft && (
        <div className="border-b border-rose-200 bg-rose-50 px-5 py-2 text-xs font-medium text-rose-800">
          Berat dan harga tawaran setiap baris wajib lebih dari 0 sebelum disimpan.
        </div>
      )}

      {allocation.items.length === 0 ? (
        <div className="px-5 py-6 text-center text-sm text-slate-500">
          Tidak ada mitra dengan sisa kapasitas cocok untuk batch ini. Hapus draft ini lalu coba{" "}
          <strong className="text-slate-700">Susun Manual</strong> atau perbarui kapasitas mitra.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Mitra &amp; Alasan</th>
                <th className="px-3 py-2.5">Ikan</th>
                <th className="px-3 py-2.5">Berat</th>
                <th className="px-3 py-2.5">Harga Tawaran</th>
                <th className="px-4 py-2.5 text-right">Pembanding Pasar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {allocation.items.map((line) => {
                const editPrice = isEditing
                  ? Number(lineEdits[line.id]?.price_per_kg ?? line.price_per_kg)
                  : line.price_per_kg;
                const diffYesterday = editPrice - line.yesterday_price;
                const diffTengkulak = editPrice - line.tengkulak_price;
                const isBelowFloor =
                  Number.isFinite(editPrice) && editPrice > 0 && diffTengkulak < 0;

                return (
                  <tr
                    key={line.id}
                    className={isBelowFloor ? "bg-rose-50/40" : "hover:bg-slate-50/60"}
                  >
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{line.partner_name}</p>
                      <p className="mt-0.5 max-w-[300px] text-xs leading-snug text-slate-500">
                        {line.reason}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium capitalize text-slate-800">
                          {line.species ?? shortCode(line.batch_id)}
                        </span>
                        {line.grade && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              line.grade === "A"
                                ? "bg-ocean-100 text-ocean-800"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            Grade {line.grade}
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[10px] text-slate-400">
                        {shortCode(line.batch_id)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 tabular-nums">
                      {isEditing ? (
                        <input
                          type="number"
                          step="0.5"
                          min={0.5}
                          value={lineEdits[line.id]?.kg ?? String(line.kg)}
                          onChange={(e) => onChangeLineEdit(line.id, "kg", e.target.value)}
                          className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-xs tabular-nums focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                        />
                      ) : (
                        <span className="font-semibold text-slate-900">{formatKg(line.kg)}</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 tabular-nums">
                      {isEditing ? (
                        <input
                          type="number"
                          min={1000}
                          step={500}
                          value={lineEdits[line.id]?.price_per_kg ?? String(line.price_per_kg)}
                          onChange={(e) =>
                            onChangeLineEdit(line.id, "price_per_kg", e.target.value)
                          }
                          className={`w-28 rounded-lg border px-2 py-1 text-xs tabular-nums focus:outline-none focus:ring-2 ${
                            isBelowFloor
                              ? "border-rose-400 bg-rose-50 text-rose-800 focus:ring-rose-100"
                              : "border-slate-300 focus:border-ocean-600 focus:ring-ocean-100"
                          }`}
                        />
                      ) : (
                        <div className="flex flex-col">
                          <span
                            className={`font-semibold ${isBelowFloor ? "text-rose-700" : "text-ocean-800"}`}
                          >
                            {formatRupiah(line.price_per_kg)}
                          </span>
                          {isBelowFloor && (
                            <span className="text-[10px] font-semibold text-rose-600">
                              Di bawah tengkulak!
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-xs tabular-nums">
                      <p className="text-slate-600">
                        Kemarin: {formatRupiah(line.yesterday_price)}{" "}
                        <span
                          className={`font-semibold ${
                            diffYesterday >= 0 ? "text-emerald-700" : "text-amber-700"
                          }`}
                        >
                          ({formatDelta(diffYesterday)})
                        </span>
                      </p>
                      <p className="mt-0.5 text-slate-500">
                        Tengkulak: {formatRupiah(line.tengkulak_price)}{" "}
                        <span
                          className={`font-semibold ${
                            diffTengkulak >= 0 ? "text-emerald-700" : "text-rose-700"
                          }`}
                        >
                          ({formatDelta(diffTengkulak)})
                        </span>
                      </p>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
