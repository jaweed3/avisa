import { Link2 } from "lucide-react";
import { formatDateTimeWib } from "../../lib/format";
import type { PartnerInviteRow } from "../../types/api";
import { StatusBadge } from "../ui/StatusBadge";
import { CopyButton } from "./CopyButton";

const INVITE_STATUS_LABEL: Record<string, string> = {
  valid: "aktif",
  used: "terpakai",
  expired: "kedaluwarsa",
};

interface PartnerInviteListProps {
  invites: PartnerInviteRow[];
  loading: boolean;
}

/** Daftar link undangan sekali pakai yang sudah dikirim ke WhatsApp mitra. */
export function PartnerInviteList({ invites, loading }: PartnerInviteListProps) {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ocean-50 text-ocean-700">
          <Link2 className="h-4.5 w-4.5" />
        </span>
        <div>
          <h2 className="font-display text-base font-bold text-ocean-900">Undangan Mitra</h2>
          <p className="text-xs text-slate-500">
            Link sekali pakai yang sudah dikirim ke WhatsApp mitra.
          </p>
        </div>
      </div>

      {loading ? (
        <p className="mt-4 text-sm text-slate-500">Memuat undangan...</p>
      ) : invites.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">
          Belum ada undangan. Tambah mitra lewat form untuk membuat link pertama.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {invites.map((invite) => (
            <li
              key={invite.id}
              className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-semibold text-slate-800">
                    {invite.partner_name}
                  </p>
                  <StatusBadge
                    value={invite.status}
                    label={INVITE_STATUS_LABEL[invite.status] ?? invite.status}
                  />
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Berlaku sampai {invite.expires_at ? formatDateTimeWib(invite.expires_at) : "—"}
                  {invite.used_at ? ` · dipakai ${formatDateTimeWib(invite.used_at)}` : ""}
                </p>
              </div>
              <CopyButton
                value={invite.url}
                label="Salin link"
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
