import { formatDateTimeWib } from "../../lib/format";
import type { PartnerInviteSummary } from "../../types/api";

/** Ringkasan undangan: nama mitra, masa berlaku, dan petunjuk email (bila diikat). */
export function InviteDetails({ invite }: { invite: PartnerInviteSummary }) {
  return (
    <dl className="mt-5 space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-sm">
      <div className="flex items-center justify-between gap-3">
        <dt className="text-slate-500">Mitra</dt>
        <dd className="text-right font-semibold text-slate-900">{invite.partner_name}</dd>
      </div>
      <div className="flex items-center justify-between gap-3">
        <dt className="text-slate-500">Berlaku sampai</dt>
        <dd className="text-right font-semibold text-slate-900">
          {invite.expires_at ? formatDateTimeWib(invite.expires_at) : "—"}
        </dd>
      </div>
      {invite.email_hint && (
        <div className="flex items-center justify-between gap-3">
          <dt className="text-slate-500">Email undangan</dt>
          <dd className="text-right font-semibold text-slate-900">{invite.email_hint}</dd>
        </div>
      )}
    </dl>
  );
}
