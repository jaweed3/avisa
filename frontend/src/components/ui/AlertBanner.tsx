import { AlertCircle, CheckCircle2, Info } from "lucide-react";

interface AlertBannerProps {
  tone?: "info" | "success" | "warning" | "error";
  message: string;
  onClose?: () => void;
}

const STYLES = {
  info: "border-sky-200 bg-sky-50 text-sky-900",
  success: "border-emerald-200 bg-emerald-50 text-emerald-900",
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  error: "border-rose-200 bg-rose-50 text-rose-900",
};

export function AlertBanner({ tone = "info", message, onClose }: AlertBannerProps) {
  const Icon = tone === "success" ? CheckCircle2 : tone === "error" ? AlertCircle : Info;
  return (
    <div
      className={`mb-4 flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${STYLES[tone]}`}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="text-xs font-medium underline underline-offset-2 opacity-75 hover:opacity-100"
        >
          Tutup
        </button>
      )}
    </div>
  );
}
