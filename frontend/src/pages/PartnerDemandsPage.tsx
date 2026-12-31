import { AlertTriangle, Pencil, Plus, RefreshCw } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { StatusBadge } from "../components/ui/StatusBadge";
import { extractApiError } from "../lib/api";
import { formatKg, formatRupiah } from "../lib/format";
import { useBoardStore } from "../stores/board.store";
import type { DemandBoardRow, Grade } from "../types/api";

export function PartnerDemandsPage() {
  const { demands, partnerProfile, loading, error, loadMitraBoard, saveMitraDemand, clearError } =
    useBoardStore();

  const [species, setSpecies] = useState("");
  const [grade, setGrade] = useState<Grade>("A");
  const [kgPerDay, setKgPerDay] = useState("50");
  const [maxPrice, setMaxPrice] = useState("30000");
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    void loadMitraBoard();
  }, [loadMitraBoard]);

  useEffect(() => {
    if (partnerProfile) {
      setGrade(partnerProfile.grades[0] ?? "A");
      setMaxPrice(String(partnerProfile.base_price));
    }
  }, [partnerProfile]);

  const capacityFree = demands[0]?.capacity_free_kg ?? partnerProfile?.capacity_kg ?? 0;
  const allowedGrades: Grade[] = partnerProfile?.grades.length ? partnerProfile.grades : ["A", "B"];
  const kgNum = Number(kgPerDay);
  const priceNum = Math.round(Number(maxPrice));
  const formError = !allowedGrades.includes(grade)
    ? `Akun Anda hanya terdaftar untuk Grade ${allowedGrades.join(", ")}.`
    : !Number.isFinite(kgNum) || kgNum <= 0
      ? "Target harian harus > 0 kg."
      : !Number.isFinite(priceNum) || priceNum <= 0
        ? "Plafon harga harus > Rp 0."
        : null;
  const exceedsCapacity =
    Boolean(partnerProfile) && Number.isFinite(kgNum) && kgNum > (partnerProfile?.capacity_kg ?? 0);

  const populateForm = (row: DemandBoardRow) => {
    setSpecies(row.demand.species ?? "");
    setGrade(row.demand.grade);
    setKgPerDay(String(row.demand.kg_per_day));
    setMaxPrice(String(row.demand.max_price_per_kg));
    setActive(row.demand.active);
    setNotice(null);
  };

  const resetForm = () => {
    setSpecies("");
    setGrade(partnerProfile?.grades[0] ?? "A");
    setKgPerDay("50");
    setMaxPrice(String(partnerProfile?.base_price ?? 30000));
    setActive(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (formError) {
      setNotice({ tone: "error", message: formError });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const cleanedSpecies = species.trim().toLowerCase();
      await saveMitraDemand({
        species: cleanedSpecies ? cleanedSpecies : null,
        grade,
        kg_per_day: kgNum,
        max_price_per_kg: priceNum,
        active,
      });
      setNotice({ tone: "success", message: "Kebutuhan harian berhasil disimpan." });
      resetForm();
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Kebutuhan Harian"
        description="Atur target pasokan harian dan plafon harga per kg agar agent mengalokasikan ikan yang sesuai untuk usaha Anda."
        actions={
          <button
            type="button"
            onClick={() => void loadMitraBoard()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Segarkan
          </button>
        }
      />

      {error && <AlertBanner tone="error" message={error} onClose={clearError} />}
      {notice && (
        <AlertBanner tone={notice.tone} message={notice.message} onClose={() => setNotice(null)} />
      )}

      {partnerProfile && (
        <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-ocean-200/80 bg-ocean-50/75 px-5 py-3.5 text-sm text-ocean-900">
          <span>
            Kapasitas Harian:{" "}
            <strong className="tabular-nums">{formatKg(partnerProfile.capacity_kg)}</strong>
          </span>
          <span>
            Sisa Kapasitas Hari Ini:{" "}
            <strong className="tabular-nums text-lagoon-teal-dark">{formatKg(capacityFree)}</strong>
          </span>
          <span>
            Grade Terdaftar: <strong>{partnerProfile.grades.join(", ")}</strong>
          </span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2">
          {demands.length === 0 ? (
            <EmptyState
              title="Belum ada aturan kebutuhan harian"
              description="Tambahkan minimal satu kebutuhan di formulir sebelah agar agent memprioritaskan stok sesuai preferensi Anda."
            />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
              <table className="w-full min-w-[480px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-3">Ikan</th>
                    <th className="px-2.5 py-3">Grade</th>
                    <th className="px-2.5 py-3">Target / Sisa</th>
                    <th className="px-2.5 py-3">Plafon Harga</th>
                    <th className="px-2.5 py-3">Status</th>
                    <th className="px-3 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {demands.map((row) => (
                    <tr key={row.demand.id} className="hover:bg-slate-50/80">
                      <td className="px-3 py-3 font-medium capitalize text-slate-900">
                        {row.demand.species ?? "Semua spesies"}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-3">Grade {row.demand.grade}</td>
                      <td className="whitespace-nowrap px-2.5 py-3 tabular-nums">
                        {formatKg(row.demand.kg_per_day)}{" "}
                        <span className="text-xs text-slate-500">
                          / {formatKg(row.remaining_demand_kg)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-3 tabular-nums">
                        {formatRupiah(row.demand.max_price_per_kg)}/kg
                      </td>
                      <td className="px-2.5 py-3">
                        <StatusBadge
                          value={row.demand.active ? "approved" : "expired"}
                          label={row.demand.active ? "Aktif" : "Nonaktif"}
                        />
                      </td>
                      <td className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => populateForm(row)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-ocean-700 transition hover:bg-ocean-50"
                        >
                          <Pencil className="h-3 w-3" />
                          Ubah
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section>
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)]"
          >
            <div className="flex items-center gap-2">
              <Plus className="h-4 w-4 text-ocean-600" />
              <h2 className="font-display text-base font-bold text-ocean-900">
                Tambah / Perbarui Kebutuhan
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Kombinasi spesies + grade yang sama akan memperbarui baris sebelumnya.
            </p>

            <div className="mt-4 space-y-3.5">
              <div>
                <label
                  htmlFor="demand-species"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Jenis Ikan (kosongkan = semua spesies)
                </label>
                <input
                  id="demand-species"
                  type="text"
                  value={species}
                  onChange={(e) => setSpecies(e.target.value)}
                  placeholder="mis. kakap, tongkol, cumi"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="demand-grade"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Grade
                  </label>
                  <select
                    id="demand-grade"
                    value={grade}
                    onChange={(e) => setGrade(e.target.value as Grade)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                  >
                    {allowedGrades.map((g) => (
                      <option key={g} value={g}>
                        Grade {g}
                      </option>
                    ))}
                  </select>
                  {allowedGrades.length === 1 && (
                    <p className="mt-1 text-[10px] text-slate-500">
                      Terbatas Grade {allowedGrades[0]} sesuai profil mitra.
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="demand-kg" className="block text-xs font-semibold text-slate-700">
                    Target (kg/hari)
                  </label>
                  <input
                    id="demand-kg"
                    type="number"
                    min={1}
                    step="any"
                    required
                    value={kgPerDay}
                    onChange={(e) => setKgPerDay(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="demand-price"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Plafon Harga / kg (Rp)
                </label>
                <input
                  id="demand-price"
                  type="number"
                  min={500}
                  step={1}
                  required
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-ocean-600 focus:ring-ocean-500"
                />
                Aktif menerima alokasi untuk kebutuhan ini
              </label>

              {exceedsCapacity && (
                <p className="flex items-start gap-1.5 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                  <span>
                    Target melebihi kapasitas harian Anda (
                    <strong>{formatKg(partnerProfile!.capacity_kg)}</strong>). Alokasi tetap
                    dibatasi otomatis sesuai sisa kapasitas.
                  </span>
                </p>
              )}

              {formError && <p className="text-xs font-semibold text-rose-700">{formError}</p>}

              <div className="flex gap-2 pt-1">
                <button
                  type="submit"
                  disabled={saving || Boolean(formError)}
                  className="flex-1 rounded-xl bg-ocean-600 px-3.5 py-2.5 text-sm font-semibold text-white transition hover:bg-ocean-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? "Menyimpan..." : "Simpan Kebutuhan"}
                </button>
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
                >
                  Reset
                </button>
              </div>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
