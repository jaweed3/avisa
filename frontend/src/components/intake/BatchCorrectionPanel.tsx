import { Check, ImagePlus, Plus, Trash2, X } from "lucide-react";
import type { ChangeEvent } from "react";
import type { BatchInput, Grade, Ice } from "../../types/api";
import { AlertBanner } from "../ui/AlertBanner";
import { StatusBadge } from "../ui/StatusBadge";

interface BatchCorrectionPanelProps {
  drafts: BatchInput[];
  source: "llm" | "fallback" | null;
  warnings: string[];
  busy: boolean;
  onAddRow: () => void;
  onRemoveRow: (idx: number) => void;
  onUpdateRow: <K extends keyof BatchInput>(idx: number, key: K, value: BatchInput[K]) => void;
  onConfirm: () => void;
}

const MAX_PHOTOS_PER_BATCH = 3;

export function BatchCorrectionPanel({
  drafts,
  source,
  warnings,
  busy,
  onAddRow,
  onRemoveRow,
  onUpdateRow,
  onConfirm,
}: BatchCorrectionPanelProps) {
  const handleAddPhotos = (idx: number, event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;
    const current = drafts[idx]?.photos ?? [];
    const remainingSlots = Math.max(0, MAX_PHOTOS_PER_BATCH - current.length);
    const picked = files.slice(0, remainingSlots);
    event.target.value = "";
    if (picked.length === 0) return;

    void Promise.all(
      picked.map(
        (file) =>
          new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
            reader.onerror = () => reject(new Error("Gagal membaca foto."));
            reader.readAsDataURL(file);
          }),
      ),
    ).then((urls) => {
      onUpdateRow(idx, "photos", [...current, ...urls.filter(Boolean)]);
    });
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
    <section className="mt-6 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-base font-bold text-ocean-900">
            Layar Koreksi &amp; Konfirmasi
          </h2>
          {source && (
            <StatusBadge
              value={source}
              label={source === "llm" ? "Ekstraksi AI (LLM)" : "Fallback deterministik"}
            />
          )}
        </div>
        <button
          type="button"
          onClick={onAddRow}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          <Plus className="h-3.5 w-3.5" />
          Tambah Baris
        </button>
      </div>

      {warnings.length > 0 && (
        <AlertBanner tone="warning" message={`Catatan parser: ${warnings.join(" | ")}`} />
      )}

      <div className="space-y-4">
        {drafts.map((item, idx) => {
          const photos = item.photos ?? [];
          return (
            <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
              <div className="grid gap-3 sm:grid-cols-6">
                <div className="sm:col-span-2">
                  <label className="text-xs font-semibold text-slate-600">Jenis Ikan</label>
                  <input
                    type="text"
                    value={item.species}
                    onChange={(e) => onUpdateRow(idx, "species", e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Berat (kg)</label>
                  <input
                    type="number"
                    min={1}
                    step="0.5"
                    value={item.kg}
                    onChange={(e) => onUpdateRow(idx, "kg", Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Grade</label>
                  <select
                    value={item.grade}
                    onChange={(e) => onUpdateRow(idx, "grade", e.target.value as Grade)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    <option value="A">Grade A</option>
                    <option value="B">Grade B</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Kondisi Es</label>
                  <select
                    value={item.ice}
                    onChange={(e) => onUpdateRow(idx, "ice", e.target.value as Ice)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    <option value="aman">Aman</option>
                    <option value="menipis">Menipis</option>
                    <option value="habis">Habis</option>
                  </select>
                </div>
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <label className="text-xs font-semibold text-slate-600">Harga Minta</label>
                    <input
                      type="number"
                      min={0}
                      placeholder="Opsional"
                      value={item.ask_price_per_kg ?? ""}
                      onChange={(e) =>
                        onUpdateRow(
                          idx,
                          "ask_price_per_kg",
                          e.target.value ? Number(e.target.value) : undefined,
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveRow(idx)}
                    className="rounded-lg border border-rose-200 bg-white p-2 text-rose-600 transition hover:bg-rose-50"
                    aria-label="Hapus baris"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Detail akad opsional: asal kapal, catatan fisik, & foto tangkapan */}
              <div className="mt-3 grid gap-3 border-t border-slate-200/80 pt-3 sm:grid-cols-6">
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-semibold text-slate-500">
                    Asal Kapal / Nelayan (opsional)
                  </label>
                  <input
                    type="text"
                    value={item.origin_label ?? ""}
                    onChange={(e) => onUpdateRow(idx, "origin_label", e.target.value || null)}
                    placeholder="mis. KM Sinar Laut · Dermaga 2"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-semibold text-slate-500">
                    Catatan Kondisi Fisik (opsional)
                  </label>
                  <input
                    type="text"
                    value={item.condition_note ?? ""}
                    onChange={(e) => onUpdateRow(idx, "condition_note", e.target.value || null)}
                    placeholder="mis. Mata jernih, insang merah, es penuh"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-semibold text-slate-500">
                    Foto Tangkapan ({photos.length}/{MAX_PHOTOS_PER_BATCH}, opsional)
                  </label>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    {photos.map((src, photoIdx) => (
                      <div key={photoIdx} className="relative h-10 w-10 shrink-0">
                        <img
                          src={src}
                          alt={`Foto ${item.species} ${photoIdx + 1}`}
                          className="h-10 w-10 rounded-lg border border-slate-300 object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(idx, photoIdx)}
                          aria-label="Hapus foto"
                          className="absolute -right-1.5 -top-1.5 rounded-full bg-rose-600 p-0.5 text-white shadow-xs hover:bg-rose-700"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    ))}
                    {photos.length < MAX_PHOTOS_PER_BATCH && (
                      <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-dashed border-ocean-300 bg-white px-2.5 py-2 text-[11px] font-semibold text-ocean-700 transition hover:bg-ocean-50">
                        <ImagePlus className="h-3.5 w-3.5" />
                        Tambah Foto
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={(e) => handleAddPhotos(idx, e)}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-5 flex justify-end">
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
        >
          <Check className="h-4 w-4" />
          Konfirmasi &amp; Simpan Batch
        </button>
      </div>
    </section>
  );
}
