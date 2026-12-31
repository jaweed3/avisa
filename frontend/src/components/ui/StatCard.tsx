interface StatCardProps {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "accent" | "warning" | "danger";
}

const TONE_MAP = {
  default: "border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(4,26,54,0.04)]",
  accent:
    "border-ocean-200/80 bg-gradient-to-br from-ocean-50 to-white shadow-[0_1px_2px_rgba(4,26,54,0.04)]",
  warning: "border-amber-200 bg-gradient-to-br from-amber-50 to-white",
  danger: "border-rose-200 bg-gradient-to-br from-rose-50 to-white",
};

export function StatCard({ label, value, hint, tone = "default" }: StatCardProps) {
  return (
    <div className={`rounded-2xl border p-4 sm:p-5 ${TONE_MAP[tone]}`}>
      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
      <p className="mt-2 font-display text-2xl font-bold tracking-tight tabular-nums text-ocean-900">
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-slate-600">{hint}</p>}
    </div>
  );
}
