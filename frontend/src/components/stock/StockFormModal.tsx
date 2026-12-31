import { ImagePlus, X } from "lucide-react";
import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { extractApiError, resolveMediaUrl, uploadBatchPhoto } from "../../lib/api";
import { formatKg } from "../../lib/format";
import type { BatchInput, BoundReason, Grade, Ice, Partner, SupplyItem } from "../../types/api";

export type StockFormPayload = Omit<BatchInput, "ask_price_per_kg"> & {
  ask_price_per_kg?: number | null;
};

interface StockFormModalProps {
  mode: "create" | "edit";
  item?: SupplyItem;
  partners: Partner[];
  busy: boolean;
  error?: string | null;
  storageAvailable?: boolean;
  onClose: () => void;
  onSubmit: (payload: StockFormPayload) => void;
}

const MAX_PHOTOS = 3;

export function StockFormModal({
  mode,
  item,
  partners,
  busy,
  error,
  storageAvailable = true,
  onClose,
  onSubmit,
}: StockFormModalProps) {
  const [species, setSpecies] = useState(item?.batch.species ?? "");
  const [kg, setKg] = useState(item ? String(item.batch.kg) : "30");
  const [grade, setGrade] = useState<Grade>(item?.batch.grade ?? "A");
  const [ice, setIce] = useState<Ice>(item?.batch.ice ?? "aman");
  const [askPrice, setAskPrice] = useState(
    item?.batch.ask_price_per_kg ? String(item.batch.ask_price_per_kg) : "",
  );
  const [originLabel, setOriginLabel] = useState(item?.batch.origin_label ?? "");
  const [conditionNote, setConditionNote] = useState(item?.batch.condition_note ?? "");
  const [photos, setPhotos] = useState<string[]>(item?.batch.photos ?? []);
  const [boundPartnerId, setBoundPartnerId] = useState(item?.batch.bound_partner_id ?? "");
  const [boundReason, setBoundReason] = useState<BoundReason>(
    item?.batch.bound_reason ?? "langganan",
  );
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleAddPhotos = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;
    const picked = files.slice(0, Math.max(0, MAX_PHOTOS - photos.length));
    event.target.value = "";
    if (picked.length === 0) return;

    setUploadingPhotos(true);
    setLocalError(null);
    try {
      const urls = await Promise.all(picked.map((file) => uploadBatchPhoto(file)));
      setPhotos((prev) => [...prev, ...urls.filter(Boolean)]);
    } catch (err) {
      setLocalError(extractApiError(err));
    } finally {
      setUploadingPhotos(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const numericKg = Number(kg);
    if (!species.trim()) {
      setLocalError("Jenis ikan wajib diisi.");
      return;
    }
    if (!Number.isFinite(numericKg) || numericKg <= 0) {
      setLocalError("Berat harus lebih dari 0 kg.");
      return;
    }
    if (mode === "edit" && item && numericKg < item.allocated_kg) {
      setLocalError(
        `Berat tidak boleh kurang dari jumlah yang sudah dialokasikan (${formatKg(item.allocated_kg)}).`,
      );
      return;
    }
    setLocalError(null);
    onSubmit({
      species: species.trim().toLowerCase(),
      kg: numericKg,
      grade,
      ice,
      ask_price_per_kg: askPrice.trim()
        ? Math.round(Number(askPrice))
        : mode === "edit"
          ? null
          : undefined,
      origin_label: originLabel.trim() || null,
      condition_note: conditionNote.trim() || null,
      photos,
      // Batch terikat hanya disetel saat pembuatan: PATCH batch menolak field ini.
      ...(mode === "create" && boundPartnerId
        ? { bound_partner_id: boundPartnerId, bound_reason: boundReason }
        : {}),
    });
  };

  const displayError = localError ?? error;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ocean-900/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={mode === "create" ? "Tambah Stok Manual" : "Edit Batch Stok"}
    >
      <button
        type="button"
        aria-label="Tutup form"
        className="fixed inset-0 cursor-default"
        onClick={onClose}
      />

      <div className="relative z-10 max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-ocean-900">
              {mode === "create" ? "Tambah Stok Manual" : `Edit Batch · ${item?.batch.species}`}
            </h2>
            <p className="text-xs text-slate-500">
              {mode === "create"
                ? "Tambahkan batch langsung tanpa lewat chat AI."
                : item && item.allocated_kg > 0
                  ? `Sudah teralokasi ${formatKg(item.allocated_kg)} — berat minimal ${formatKg(item.allocated_kg)}.`
                  : "Perbarui detail stok, kondisi es, harga minta, atau dokumentasi foto."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          {displayError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {displayError}
            </div>
          )}

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="stock-species" className="block text-xs font-semibold text-slate-700">
                Jenis Ikan *
              </label>
              <input
                id="stock-species"
                type="text"
                required
                value={species}
                onChange={(e) => setSpecies(e.target.value)}
                placeholder="mis. tenggiri, kakap, tongkol"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm capitalize focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
              />
            </div>

            <div>
              <label htmlFor="stock-kg" className="block text-xs font-semibold text-slate-700">
                Berat Total (kg) *
              </label>
              <input
                id="stock-kg"
                type="number"
                required
                step="0.5"
                min={0.5}
                value={kg}
                onChange={(e) => setKg(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
              />
            </div>

            <div>
              <label htmlFor="stock-grade" className="block text-xs font-semibold text-slate-700">
                Grade
              </label>
              <select
                id="stock-grade"
                value={grade}
                disabled={mode === "edit"}
                onChange={(e) => setGrade(e.target.value as Grade)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100 disabled:bg-slate-100 disabled:text-slate-500"
              >
                <option value="A">Grade A (Resto / Pasar)</option>
                <option value="B">Grade B (Pengolah / UMKM)</option>
              </select>
              {mode === "edit" && item?.batch.grade === "A" && (
                <p className="mt-1 text-[11px] text-amber-700">
                  Untuk menurunkan Grade A ke B, gunakan aksi <strong>Turun Grade</strong> di tabel.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="stock-ice" className="block text-xs font-semibold text-slate-700">
                Kondisi Es
              </label>
              <select
                id="stock-ice"
                value={ice}
                onChange={(e) => setIce(e.target.value as Ice)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
              >
                <option value="aman">Aman</option>
                <option value="menipis">Menipis</option>
                <option value="habis">Habis</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="stock-price" className="block text-xs font-semibold text-slate-700">
                Harga Minta / kg (Rp, opsional)
              </label>
              <input
                id="stock-price"
                type="number"
                min={0}
                step={500}
                value={askPrice}
                onChange={(e) => setAskPrice(e.target.value)}
                placeholder="Kosong = harga dasar mitra"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
              />
            </div>

            <div>
              <label htmlFor="stock-origin" className="block text-xs font-semibold text-slate-700">
                Asal Kapal / Nelayan (opsional)
              </label>
              <input
                id="stock-origin"
                type="text"
                value={originLabel}
                onChange={(e) => setOriginLabel(e.target.value)}
                placeholder="mis. KM Sinar Laut · Dermaga Barat"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
              />
            </div>
          </div>

          <div>
            <label htmlFor="stock-note" className="block text-xs font-semibold text-slate-700">
              Catatan Kondisi Fisik (opsional)
            </label>
            <textarea
              id="stock-note"
              rows={2}
              value={conditionNote}
              onChange={(e) => setConditionNote(e.target.value)}
              placeholder="mis. Mata jernih, insang merah segar, boks es penuh"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
            />
          </div>

          {mode === "create" ? (
            <div className="grid gap-3.5 rounded-2xl border border-ocean-100 bg-ocean-50/40 p-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="stock-bound-partner"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Terikat ke Mitra (opsional)
                </label>
                <select
                  id="stock-bound-partner"
                  value={boundPartnerId}
                  onChange={(e) => setBoundPartnerId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                >
                  <option value="">Tidak terikat</option>
                  {partners.map((partner) => (
                    <option key={partner.id} value={partner.id}>
                      {partner.name}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-500">
                  Batch terikat hanya akan ditawarkan ke mitra ini.
                </p>
              </div>

              <div>
                <label
                  htmlFor="stock-bound-reason"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Alasan Ikatan
                </label>
                <select
                  id="stock-bound-reason"
                  value={boundReason}
                  disabled={!boundPartnerId}
                  onChange={(e) => setBoundReason(e.target.value as BoundReason)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100 disabled:bg-slate-100 disabled:text-slate-500"
                >
                  <option value="langganan">Langganan</option>
                  <option value="utang">Utang</option>
                </select>
                <p className="mt-1 text-[11px] text-slate-500">
                  Aktif hanya kalau mitra terikat dipilih.
                </p>
              </div>
            </div>
          ) : (
            item?.batch.bound_partner_id && (
              <p className="rounded-xl border border-ocean-100 bg-ocean-50/60 px-3.5 py-2.5 text-xs text-ocean-900">
                Batch ini terikat ke{" "}
                <strong>
                  {partners.find((partner) => partner.id === item.batch.bound_partner_id)?.name ??
                    item.batch.bound_partner_id}
                </strong>{" "}
                ({item.batch.bound_reason ?? "langganan"}). Ikatan hanya bisa diubah lewat batch
                baru.
              </p>
            )
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Foto Tangkapan ({photos.length}/{MAX_PHOTOS}, opsional)
            </label>
            <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
              {photos.map((src, idx) => (
                <div key={idx} className="relative h-14 w-16 shrink-0">
                  <img
                    src={resolveMediaUrl(src)}
                    alt={`Foto stok ${idx + 1}`}
                    className="h-14 w-16 rounded-xl border border-slate-200 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label="Hapus foto"
                    className="absolute -right-1.5 -top-1.5 rounded-full bg-rose-600 p-0.5 text-white shadow-xs hover:bg-rose-700"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              {photos.length < MAX_PHOTOS && (
                <label
                  className={`inline-flex h-14 items-center gap-1.5 rounded-xl border border-dashed px-3.5 text-xs font-semibold transition ${
                    storageAvailable
                      ? "cursor-pointer border-ocean-300 bg-ocean-50/40 text-ocean-700 hover:bg-ocean-50"
                      : "cursor-not-allowed border-slate-300 bg-slate-100 text-slate-400"
                  }`}
                >
                  <ImagePlus className="h-4 w-4" />
                  {!storageAvailable
                    ? "Storage Offline"
                    : uploadingPhotos
                      ? "Mengunggah..."
                      : "Tambah Foto"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    disabled={busy || uploadingPhotos || !storageAvailable}
                    onChange={(e) => void handleAddPhotos(e)}
                    className="hidden"
                  />
                </label>
              )}
            </div>
            {!storageAvailable && (
              <p className="mt-1.5 text-[11px] font-medium text-amber-700">
                Penyimpanan foto (RustFS S3) sedang tidak aktif. Simpan data batch tetap bisa
                berjalan tanpa foto.
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busy || uploadingPhotos}
              className="rounded-xl bg-ocean-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-ocean-700 disabled:opacity-60"
            >
              {busy ? "Menyimpan..." : mode === "create" ? "Simpan Batch" : "Simpan Perubahan"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
