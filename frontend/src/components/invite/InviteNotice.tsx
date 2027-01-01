import type { LucideIcon } from "lucide-react";
import { Link } from "react-router";

interface InviteNoticeProps {
  icon: LucideIcon;
  tone: "amber" | "rose";
  title: string;
  body: string;
  actionTo: string;
  actionLabel: string;
}

const TONE_CLASS = {
  amber: "bg-amber-50 text-amber-600",
  rose: "bg-rose-50 text-rose-600",
} as const;

/** Kartu pemberitahuan undangan tidak bisa dipakai (tidak ditemukan / terpakai / kedaluwarsa). */
export function InviteNotice({
  icon: Icon,
  tone,
  title,
  body,
  actionTo,
  actionLabel,
}: InviteNoticeProps) {
  return (
    <div className="text-center">
      <div
        className={`mx-auto flex h-12 w-12 items-center justify-center rounded-2xl ${TONE_CLASS[tone]}`}
      >
        <Icon className="h-5.5 w-5.5" />
      </div>
      <h1 className="mt-4 font-display text-lg font-bold text-ocean-900">{title}</h1>
      <p className="mt-2 text-sm text-slate-600">{body}</p>
      <Link
        to={actionTo}
        className="mt-5 inline-flex w-full items-center justify-center rounded-xl bg-ocean-800 px-4 py-3 text-sm font-bold text-white transition hover:bg-ocean-900"
      >
        {actionLabel}
      </Link>
    </div>
  );
}
