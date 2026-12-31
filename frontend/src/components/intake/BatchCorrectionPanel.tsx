import { Check, ChevronDown, ChevronUp, ImagePlus, Plus, Trash2, X } from "lucide-react";
import { useState, type ChangeEvent } from "react";
import { extractApiError, resolveMediaUrl, uploadBatchPhoto } from "../../lib/api";
import { formatKg } from "../../lib/format";
import type { BatchInput, Grade, Ice } from "../../types/api";

interface BatchCorrectionPanelProps {
  drafts: BatchInput[];
  busy: boolean;
  onAddRow: () => void;
  onRemoveRow: (idx: number) => void;
  onUpdateRow: <K extends keyof BatchInput>(idx: number, key: K, value: BatchInput[K]) => void;
  onConfirm: () => void;
}

const MAX_PHOTOS_PER_BATCH = 3;

export function BatchCorrectionPanel({
  drafts,
  busy,
  onAddRow,
  onRemoveRow,
  onUpdateRow,
  onConfirm,
}: BatchCorrectionPanelProps) {
  const [expandedRows, setExpandedRows] = useState<Record<number, boolean>>({});
  const [photoErrors, setPhotoErrors] = useState<Record<number, string | null>>({});
  const [uploadingRow, setUploadingRow] = useState<number | null>(null);
  const totalKg = drafts.reduce((sum, item) => sum + (Number(item.kg) || 0), 0);

  const isRowExpanded = (idx: number, item: BatchInput) => {
    if (expandedRows[idx] !== undefined) return expandedRows[idx];
    return Boolean(item.origin_label || item.condition_note || (item.photos?.length ?? 0) > 0);
  };

  const toggleRow = (idx: number, currentOpen: boolean) => {
    setExpandedRows((prev) => ({ ...prev, [idx]: !currentOpen }));
  };

  const handleAddPhotos = async (idx: number, event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;
    const current = drafts[idx]?.photos ?? [];
    const remainingSlots = Math.max(0, MAX_PHOTOS_PER_BATCH - current.length);
    const picked = files.slice(0, remainingSlots);
    event.target.value = "";
    if (picked.length === 0) return;

    setUploadingRow(idx);
    setPhotoErrors((prev) => ({ ...prev, [idx]: null }));
    try {
      const urls = await Promise.all(picked.map((file) => uploadBatchPhoto(file)));
      onUpdateRow(idx, "photos", [...current, ...urls.filter(Boolean)]);
    } catch (err) {
      setPhotoErrors((prev) => ({ ...prev, [idx]: extractApiError(err) }));
    } finally {
      setUploadingRow(null);
    }
  };

  const handleRemovePhoto = (idx: number, photoIdx: number) => {
    const current = drafts[idx]?.photos ?? [];
    onUpdateRow(
      idx,
      "photos",
      current.filter((_, i) => i !== photoIdx),
    );
  };

  return (
    <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/80">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-3.5 py-2.5">
        <p className="text-xs font-semibold text-ocean-900">
          Kartu Koreksi ·{" "}
          <span className="font-mono tabular-nums text-lagoon-teal-dark">
            {drafts.length} batch · {formatKg(totalKg)}
          </span>
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={onAddRow}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
        >
          <Plus className="h-3.5 w-3.5" />
          Baris
        </button>
      </div>

      <div className="divide-y divide-slate-200/70">
        {drafts.map((item, idx) => {
          const photos = item.photos ?? [];
          const expanded = isRowExpanded(idx, item);
          const hasExtra = Boolean(item.origin_label || item.condition_note || photos.length > 0);
          return (
            <div key={idx} className="p-3">
              <div className="grid gap-2.5 sm:grid-cols-12">
                <div className="sm:col-span-3">
                  <label className="text-[11px] font-semibold text-slate-500">Jenis Ikan</label>
                  <input
                    type="text"
                    value={item.species}
                    disabled={busy}
                    onChange={(e) => onUpdateRow(idx, "species", e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm capitalize focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-semibold text-slate-500">Berat (kg)</label>
                  <input
                    type="number"
                    min={1}
                    step="0.5"
                    value={item.kg}
                    disabled={busy}
                    onChange={(e) => onUpdateRow(idx, "kg", Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-semibold text-slate-500">Grade</label>
                  <select
                    value={item.grade}
                    disabled={busy}
                    onChange={(e) => onUpdateRow(idx, "grade", e.target.value as Grade)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                  >
                    <option value="A">A</option>
                    <option value="B">B</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-semibold text-slate-500">Kondisi Es</label>
                  <select
                    value={item.ice}
                    disabled={busy}
                    onChange={(e) => onUpdateRow(idx, "ice", e.target.value as Ice)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                  >
                    <option value="aman">Aman</option>
                    <option value="menipis">Menipis</option>
                    <option value="habis">Habis</option>
                  </select>
                </div>
                <div className="flex items-end gap-1.5 sm:col-span-3">
                  <div className="min-w-0 flex-1">
                    <label className="text-[11px] font-semibold text-slate-500">
                      Harga/kg (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      placeholder="Auto"
                      value={item.ask_price_per_kg ?? ""}
                      disabled={busy}
                      onChange={(e) =>
                        onUpdateRow(
                          idx,
                          "ask_price_per_kg",
                          e.target.value ? Number(e.target.value) : undefined,
                        )
                      }
                      className="mt-1 w-full min-w-[78px] rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm tabular-nums focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                    />
                  </div>
                  {drafts.length > 1 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRemoveRow(idx)}
                      className="shrink-0 rounded-lg border border-rose-200 bg-white p-2 text-rose-600 transition hover:bg-rose-50 disabled:opacity-60"
                      aria-label="Hapus baris"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => toggleRow(idx, expanded)}
                className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-ocean-700 hover:text-ocean-900"
              >
                {expanded ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                Detail akad &amp; foto
                {hasExtra && !expanded && (
                  <span className="rounded-full bg-ocean-100 px-1.5 py-0.5 font-mono text-[10px] text-ocean-800">
                    {photos.length > 0 ? `${photos.length} foto` : "terisi"}
                  </span>
                )}
              </button>

              {expanded && (
                <div className="mt-2.5 grid gap-2.5 rounded-xl border border-slate-200/80 bg-white p-3 sm:grid-cols-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500">
                      Asal Kapal / Nelayan
                    </label>
                    <input
                      type="text"
                      value={item.origin_label ?? ""}
                      disabled={busy}
                      onChange={(e) => onUpdateRow(idx, "origin_label", e.target.value || null)}
                      placeholder="mis. KM Sinar Laut"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500">
                      Catatan Kondisi Fisik
                    </label>
                    <input
                      type="text"
                      value={item.condition_note ?? ""}
                      disabled={busy}
                      onChange={(e) => onUpdateRow(idx, "condition_note", e.target.value || null)}
                      placeholder="Mata jernih, es penuh"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500">
                      Foto ({photos.length}/{MAX_PHOTOS_PER_BATCH})
                    </label>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {photos.map((src, photoIdx) => (
                        <div key={photoIdx} className="relative h-9 w-9 shrink-0">
                          <img
                            src={resolveMediaUrl(src)}
                            alt={`Foto ${item.species} ${photoIdx + 1}`}
                            className="h-9 w-9 rounded-lg border border-slate-200 object-cover"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRemovePhoto(idx, photoIdx)}
                            aria-label="Hapus foto"
                            className="absolute -right-1 -top-1 rounded-full bg-rose-600 p-0.5 text-white shadow-xs hover:bg-rose-700"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      ))}
                      {photos.length < MAX_PHOTOS_PER_BATCH && (
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-dashed border-ocean-300 bg-ocean-50/40 px-2 py-1.5 text-[11px] font-semibold text-ocean-700 transition hover:bg-ocean-50">
                          <ImagePlus className="h-3.5 w-3.5" />
                          {uploadingRow === idx ? "Mengunggah..." : "Foto"}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            multiple
                            disabled={busy || uploadingRow !== null}
                            onChange={(e) => void handleAddPhotos(idx, e)}
                            className="hidden"
                          />
                        </label>
                      )}
                    </div>
                    {photoErrors[idx] && (
                      <p className="mt-1 text-[11px] font-medium text-rose-700">
                        {photoErrors[idx]}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 bg-white px-3.5 py-2.5">
        <p className="text-[11px] text-slate-500">
          Pastikan berat &amp; kondisi es sudah benar sebelum dikonfirmasi.
        </p>
        <button
          type="button"
          disabled={busy || drafts.length === 0}
          onClick={onConfirm}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
        >
          <Check className="h-4 w-4" />
          {busy ? "Menyimpan..." : "Konfirmasi & Simpan Batch"}
        </button>
      </div>
    </div>
  );
}
