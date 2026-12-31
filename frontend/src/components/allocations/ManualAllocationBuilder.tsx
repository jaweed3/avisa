import { AlertTriangle, Plus, Trash2, Wrench } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { formatKg, formatRupiah, shortCode } from "../../lib/format";
import type { ManualAllocationLineInput } from "../../stores/board.store";
import type { DemandBoardRow, Partner, SupplyItem } from "../../types/api";

interface DraftLine {
  rowId: string;
  batchId: string;
  partnerId: string;
  kg: string;
  pricePerKg: string;
  reason: string;
}

interface ManualAllocationBuilderProps {
  unallocated: SupplyItem[];
  partners: Partner[];
  demands: DemandBoardRow[];
  busy: boolean;
  onSubmit: (items: ManualAllocationLineInput[]) => void;
}

function makeRowId(): string {
  return `row-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function ManualAllocationBuilder({
  unallocated,
  partners,
  demands,
  busy,
  onSubmit,
}: ManualAllocationBuilderProps) {
  const partnerFreeMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of partners) {
      const row = demands.find((d) => d.demand.partner_id === p.id);
      map.set(p.id, row ? Math.max(0, row.capacity_free_kg) : p.capacity_kg);
    }
    return map;
  }, [partners, demands]);

  const buildInitialLine = (batch?: SupplyItem): DraftLine => {
    const targetBatch = batch ?? unallocated[0];
    if (!targetBatch) {
      return { rowId: makeRowId(), batchId: "", partnerId: "", kg: "", pricePerKg: "", reason: "" };
    }
    const compat = partners.filter((p) => p.grades.includes(targetBatch.batch.grade));
    const bestPartner =
      compat.find((p) => (partnerFreeMap.get(p.id) ?? 0) > 0) ?? compat[0] ?? partners[0];
    const freeKg = bestPartner ? (partnerFreeMap.get(bestPartner.id) ?? 0) : 0;
    const defaultKg = Math.min(targetBatch.remaining_kg, freeKg > 0 ? freeKg : 0);
    const defaultPrice = targetBatch.batch.ask_price_per_kg ?? bestPartner?.base_price ?? 0;
    return {
      rowId: makeRowId(),
      batchId: targetBatch.batch.id,
      partnerId: bestPartner?.id ?? "",
      kg: defaultKg > 0 ? String(Number(defaultKg.toFixed(1))) : "",
      pricePerKg: defaultPrice > 0 ? String(defaultPrice) : "",
      reason: "",
    };
  };

  const [lines, setLines] = useState<DraftLine[]>(() => [buildInitialLine()]);

  const batchUsedMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of lines) {
      const n = Number(l.kg);
      if (l.batchId && Number.isFinite(n) && n > 0) {
        map.set(l.batchId, Number(((map.get(l.batchId) ?? 0) + n).toFixed(2)));
      }
    }
    return map;
  }, [lines]);

  const partnerUsedMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of lines) {
      const n = Number(l.kg);
      if (l.partnerId && Number.isFinite(n) && n > 0) {
        map.set(l.partnerId, Number(((map.get(l.partnerId) ?? 0) + n).toFixed(2)));
      }
    }
    return map;
  }, [lines]);

  const updateLine = (rowId: string, patch: Partial<DraftLine>) => {
    setLines((prev) =>
      prev.map((row) => {
        if (row.rowId !== rowId) return row;
        const next = { ...row, ...patch };
        if (patch.batchId !== undefined) {
          const b = unallocated.find((s) => s.batch.id === patch.batchId);
          if (b) {
            const compat = partners.filter((p) => p.grades.includes(b.batch.grade));
            const stillCompat = compat.some((p) => p.id === next.partnerId);
            if (!stillCompat) {
              const pick = compat.find((p) => (partnerFreeMap.get(p.id) ?? 0) > 0) ?? compat[0];
              next.partnerId = pick?.id ?? "";
            }
            const partnerObj = partners.find((p) => p.id === next.partnerId);
            next.pricePerKg = String(b.batch.ask_price_per_kg ?? partnerObj?.base_price ?? "");
          }
        } else if (patch.partnerId !== undefined) {
          const b = unallocated.find((s) => s.batch.id === next.batchId);
          const partnerObj = partners.find((p) => p.id === patch.partnerId);
          if (partnerObj && !b?.batch.ask_price_per_kg) {
            next.pricePerKg = String(partnerObj.base_price);
          }
        }
        return next;
      }),
    );
  };

  const addLine = () => {
    const nextBatch =
      unallocated.find((s) => s.remaining_kg - (batchUsedMap.get(s.batch.id) ?? 0) > 0) ??
      unallocated[0];
    setLines((prev) => [...prev, buildInitialLine(nextBatch)]);
  };

  const removeLine = (rowId: string) => {
    setLines((prev) => (prev.length > 1 ? prev.filter((r) => r.rowId !== rowId) : prev));
  };

  const rowErrors = lines.map((line) => {
    const errors: string[] = [];
    const batch = unallocated.find((s) => s.batch.id === line.batchId);
    const partner = partners.find((p) => p.id === line.partnerId);
    const kg = Number(line.kg);
    const price = Number(line.pricePerKg);

    if (!batch) errors.push("Pilih batch aktif.");
    if (!partner) errors.push("Pilih mitra penerima.");
    if (batch && partner && !partner.grades.includes(batch.batch.grade)) {
      errors.push(`${partner.name} tidak menerima Grade ${batch.batch.grade}.`);
    }
    if (!Number.isFinite(kg) || kg <= 0) {
      errors.push("Berat harus > 0 kg.");
    } else {
      if (batch && (batchUsedMap.get(batch.batch.id) ?? 0) > batch.remaining_kg) {
        errors.push(`Total ${batch.batch.species} melebihi sisa ${formatKg(batch.remaining_kg)}.`);
      }
      if (partner) {
        const free = partnerFreeMap.get(partner.id) ?? 0;
        if ((partnerUsedMap.get(partner.id) ?? 0) > free) {
          errors.push(`Total ${partner.name} melebihi kapasitas ${formatKg(free)}.`);
        }
      }
    }
    if (!Number.isFinite(price) || price <= 0) {
      errors.push("Harga tawaran harus > 0.");
    }
    return errors;
  });

  const hasErrors = rowErrors.some((errs) => errs.length > 0);
  const totalKg = lines.reduce((sum, l) => sum + (Number(l.kg) > 0 ? Number(l.kg) : 0), 0);
  const totalValue = lines.reduce(
    (sum, l) =>
      sum +
      (Number(l.kg) > 0 && Number(l.pricePerKg) > 0
        ? Math.round(Number(l.kg) * Number(l.pricePerKg))
        : 0),
    0,
  );
  const belowFloorCount = lines.filter((l) => {
    const partner = partners.find((p) => p.id === l.partnerId);
    const price = Number(l.pricePerKg);
    return partner && Number.isFinite(price) && price > 0 && price < partner.tengkulak_price;
  }).length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (hasErrors || lines.length === 0) return;
    onSubmit(
      lines.map((l) => ({
        batch_id: l.batchId,
        partner_id: l.partnerId,
        kg: Number(l.kg),
        price_per_kg: Math.round(Number(l.pricePerKg)),
        ...(l.reason.trim() ? { reason: l.reason.trim() } : {}),
      })),
    );
  };

  if (unallocated.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 text-center">
        <p className="text-sm font-medium text-slate-700">
          Tidak ada stok aktif tersisa untuk disusun manual.
        </p>
        <Link
          to="/tpi/stock"
          className="mt-3 inline-flex items-center rounded-xl border border-ocean-200 bg-ocean-50 px-3.5 py-2 text-xs font-semibold text-ocean-800 transition hover:bg-ocean-100"
        >
          Kelola / Tambah Stok
        </Link>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-ocean-900">
            <Wrench className="h-4 w-4 text-ocean-600" />
            Susun Draft Manual
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Berfungsi penuh tanpa AI/LLM. Pilih batch aktif, mitra sesuai grade &amp; kapasitas,
            lalu pecah ke beberapa baris jika perlu.
          </p>
        </div>
        <button
          type="button"
          onClick={addLine}
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-ocean-200 bg-ocean-50 px-3 py-1.5 text-xs font-semibold text-ocean-800 transition hover:bg-ocean-100"
        >
          <Plus className="h-3.5 w-3.5" />
          Tambah Baris
        </button>
      </div>

      <div className="space-y-3">
        {lines.map((line, idx) => {
          const selectedBatch = unallocated.find((s) => s.batch.id === line.batchId);
          const compatPartners = selectedBatch
            ? partners.filter((p) => p.grades.includes(selectedBatch.batch.grade))
            : partners;
          const selectedPartner = partners.find((p) => p.id === line.partnerId);
          const priceNum = Number(line.pricePerKg);
          const isBelowFloor =
            Boolean(selectedPartner) &&
            Number.isFinite(priceNum) &&
            priceNum > 0 &&
            priceNum < (selectedPartner?.tengkulak_price ?? 0);
          const errs = rowErrors[idx] ?? [];

          return (
            <div
              key={line.rowId}
              className={`rounded-xl border p-3.5 ${
                errs.length > 0
                  ? "border-rose-200 bg-rose-50/40"
                  : isBelowFloor
                    ? "border-amber-300 bg-amber-50/40"
                    : "border-slate-200 bg-slate-50/50"
              }`}
            >
              <div className="grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Batch Aktif
                  </label>
                  <select
                    value={line.batchId}
                    onChange={(e) => updateLine(line.rowId, { batchId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                  >
                    {unallocated.map((item) => (
                      <option key={item.batch.id} value={item.batch.id}>
                        {item.batch.species.charAt(0).toUpperCase() + item.batch.species.slice(1)} ·
                        Grade {item.batch.grade} · Sisa {formatKg(item.remaining_kg)} (
                        {shortCode(item.batch.id)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Mitra (Sesuai Grade)
                  </label>
                  <select
                    value={line.partnerId}
                    onChange={(e) => updateLine(line.rowId, { partnerId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                  >
                    <option value="">Pilih mitra...</option>
                    {compatPartners.map((p) => {
                      const free = partnerFreeMap.get(p.id) ?? 0;
                      return (
                        <option key={p.id} value={p.id}>
                          {p.name} ({free > 0 ? `butuh ${formatKg(free)}` : "kuota penuh"})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Berat (kg)
                  </label>
                  <input
                    type="number"
                    min={0.5}
                    step="0.5"
                    value={line.kg}
                    onChange={(e) => updateLine(line.rowId, { kg: e.target.value })}
                    placeholder="kg"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs tabular-nums focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                  />
                </div>

                <div className="sm:col-span-2">
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Harga / kg
                    </label>
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeLine(line.rowId)}
                        aria-label={`Hapus baris ${idx + 1}`}
                        className="rounded p-0.5 text-rose-500 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    min={1000}
                    step={500}
                    value={line.pricePerKg}
                    onChange={(e) => updateLine(line.rowId, { pricePerKg: e.target.value })}
                    placeholder="Rp"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs tabular-nums focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                  />
                </div>
              </div>

              <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <input
                  type="text"
                  value={line.reason}
                  onChange={(e) => updateLine(line.rowId, { reason: e.target.value })}
                  placeholder="Alasan / catatan singkat (opsional, mis. alokasi darurat es menipis)"
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100 sm:max-w-md"
                />
                {selectedPartner && (
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] tabular-nums text-slate-500">
                    <span>Kemarin: {formatRupiah(selectedPartner.yesterday_price)}</span>
                    <span className={isBelowFloor ? "font-semibold text-rose-700" : ""}>
                      Tengkulak: {formatRupiah(selectedPartner.tengkulak_price)}
                    </span>
                  </p>
                )}
              </div>

              {isBelowFloor && (
                <p className="mt-2 inline-flex items-center gap-1 rounded-lg bg-rose-100 px-2.5 py-1 text-[11px] font-semibold text-rose-800">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  Harga di bawah harga tengkulak ({formatRupiah(selectedPartner!.tengkulak_price)}).
                  Tetap bisa disimpan, namun wajib konfirmasi ulang di Approval Gate.
                </p>
              )}

              {errs.length > 0 && (
                <p className="mt-2 text-xs font-medium text-rose-700">{errs.join(" • ")}</p>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
        <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums text-slate-600">
          <span>
            <strong className="text-slate-900">{lines.length}</strong> baris
          </span>
          <span>
            Total <strong className="text-slate-900">{formatKg(totalKg)}</strong>
          </span>
          <span>
            Estimasi <strong className="text-ocean-800">{formatRupiah(totalValue)}</strong>
          </span>
          {belowFloorCount > 0 && (
            <span className="rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-800">
              {belowFloorCount} baris &lt; tengkulak
            </span>
          )}
        </div>
        <button
          type="submit"
          disabled={busy || hasErrors || lines.length === 0}
          className="inline-flex items-center gap-1.5 rounded-xl bg-ocean-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-ocean-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? "Menyimpan Draft..." : "Simpan Draft Manual"}
        </button>
      </div>
    </form>
  );
}
