interface PartnerComparisonFieldsProps {
  yesterdayPrice: string;
  tengkulakPrice: string;
  onYesterdayChange: (value: string) => void;
  onTengkulakChange: (value: string) => void;
}

/** Detail opsional form tambah mitra: harga pembanding kemarin & tengkulak (default = harga dasar). */
export function PartnerComparisonFields({
  yesterdayPrice,
  tengkulakPrice,
  onYesterdayChange,
  onTengkulakChange,
}: PartnerComparisonFieldsProps) {
  const fieldClass =
    "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm transition focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100";
  return (
    <details className="rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5">
      <summary className="cursor-pointer text-xs font-semibold text-slate-600">
        Harga pembanding (opsional)
      </summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="mitra-yesterday" className="block text-xs font-semibold text-slate-600">
            Harga kemarin (Rp/kg)
          </label>
          <input
            id="mitra-yesterday"
            inputMode="numeric"
            value={yesterdayPrice}
            onChange={(e) => onYesterdayChange(e.target.value)}
            placeholder="= harga dasar"
            className={fieldClass}
          />
        </div>
        <div>
          <label htmlFor="mitra-tengkulak" className="block text-xs font-semibold text-slate-600">
            Harga tengkulak (Rp/kg)
          </label>
          <input
            id="mitra-tengkulak"
            inputMode="numeric"
            value={tengkulakPrice}
            onChange={(e) => onTengkulakChange(e.target.value)}
            placeholder="= harga dasar"
            className={fieldClass}
          />
        </div>
      </div>
    </details>
  );
}
