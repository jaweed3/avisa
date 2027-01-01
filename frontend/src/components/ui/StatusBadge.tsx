const STATUS_STYLES: Record<string, string> = {
  kritis: "bg-rose-100 text-rose-800 border-rose-200",
  segera: "bg-amber-100 text-amber-800 border-amber-200",
  aman: "bg-emerald-100 text-emerald-800 border-emerald-200",
  menipis: "bg-amber-100 text-amber-800 border-amber-200",
  habis: "bg-rose-100 text-rose-800 border-rose-200",
  draft: "bg-slate-100 text-slate-700 border-slate-200",
  confirmed: "bg-sky-100 text-sky-800 border-sky-200",
  allocated: "bg-emerald-100 text-emerald-800 border-emerald-200",
  approved: "bg-emerald-100 text-emerald-800 border-emerald-200",
  done: "bg-slate-100 text-slate-700 border-slate-200",
  sent: "bg-sky-100 text-sky-800 border-sky-200",
  negotiating: "bg-amber-100 text-amber-800 border-amber-200",
  accepted: "bg-emerald-100 text-emerald-800 border-emerald-200",
  rejected: "bg-rose-100 text-rose-800 border-rose-200",
  expired: "bg-slate-200 text-slate-700 border-slate-300",
  locked: "bg-ocean-100 text-ocean-800 border-ocean-200",
  settled: "bg-emerald-100 text-emerald-800 border-emerald-200",
  cancelled: "bg-rose-100 text-rose-800 border-rose-200",
  llm: "bg-violet-100 text-violet-800 border-violet-200",
  fallback: "bg-amber-100 text-amber-800 border-amber-200",
  running: "bg-sky-100 text-sky-800 border-sky-200",
  failed: "bg-rose-100 text-rose-800 border-rose-200",
  pending: "bg-slate-100 text-slate-600 border-slate-200",
  valid: "bg-emerald-100 text-emerald-800 border-emerald-200",
  used: "bg-slate-100 text-slate-700 border-slate-200",
};

interface StatusBadgeProps {
  value: string;
  label?: string;
}

export function StatusBadge({ value, label }: StatusBadgeProps) {
  const style = STATUS_STYLES[value] ?? "bg-slate-100 text-slate-700 border-slate-200";
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${style}`}
    >
      {label ?? value}
    </span>
  );
}
