import { Link2 } from "lucide-react";
import { formatDateTimeWib } from "../../lib/format";
import type { Partner, PartnerInvite } from "../../types/api";
import { CopyButton } from "./CopyButton";

interface CreatedInviteCardProps {
  partner: Partner;
  invite: PartnerInvite;
}

/** Kartu hasil tambah mitra: link undangan siap salin + info link sudah dikirim ke WA. */
export function CreatedInviteCard({ partner, invite }: CreatedInviteCardProps) {
  return (
    <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
      <p className="text-sm font-bold text-emerald-900">
        {partner.name} ditambahkan — link undangan siap
      </p>
      <p className="mt-1 text-xs text-emerald-800">
        Link juga sudah dikirim ke WhatsApp mitra.
        {invite.expires_at
          ? ` Berlaku sampai ${formatDateTimeWib(invite.expires_at)}, sekali pakai.`
          : " Sekali pakai."}
      </p>
      <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2">
        <Link2 className="h-4 w-4 shrink-0 text-emerald-700" />
        <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-700">
          {invite.url}
        </code>
        <CopyButton
          value={invite.url}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50"
        />
      </div>
    </div>
  );
}
