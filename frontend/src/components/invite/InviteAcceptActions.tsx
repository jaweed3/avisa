import { LogOut } from "lucide-react";
import { Link } from "react-router";
import { IS_DEV } from "../../lib/env";
import type { PartnerInviteSummary } from "../../types/api";
import { AlertBanner } from "../ui/AlertBanner";
import { GoogleMark } from "../ui/GoogleMark";

interface InviteAcceptActionsProps {
  token: string;
  invite: PartnerInviteSummary;
  /** Akun yang sedang login adalah pelelang (LPI) — undangan mitra tidak untuknya. */
  isPelelang: boolean;
  accepting: boolean;
  googleBusy: boolean;
  acceptError: string | null;
  onGoogle: () => void;
  onSignOut: () => void;
}

/** Aksi di bawah detail undangan valid: terima lewat Google, atau keluar bila akun pelelang. */
export function InviteAcceptActions({
  token,
  invite,
  isPelelang,
  accepting,
  googleBusy,
  acceptError,
  onGoogle,
  onSignOut,
}: InviteAcceptActionsProps) {
  return (
    <>
      {acceptError && (
        <div className="mt-4">
          <AlertBanner tone="error" message={acceptError} />
        </div>
      )}

      {isPelelang ? (
        <div className="mt-5 space-y-3">
          <AlertBanner
            tone="info"
            message="Kamu sedang masuk sebagai pelelang (LPI). Undangan mitra hanya bisa diterima akun mitra — keluar dulu lalu masuk dengan Google akun mitra."
          />
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <LogOut className="h-4 w-4" />
            Keluar dari akun pelelang
          </button>
        </div>
      ) : accepting ? (
        <div className="mt-5 flex items-center justify-center gap-2.5 rounded-xl border border-ocean-200 bg-ocean-50 px-4 py-3 text-sm font-semibold text-ocean-800">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-ocean-200 border-t-ocean-600" />
          Menautkan akun ke data mitra...
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          <button
            type="button"
            onClick={onGoogle}
            disabled={googleBusy || accepting}
            className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-ocean-800 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-ocean-900 disabled:opacity-60"
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white">
              <GoogleMark />
            </span>
            {googleBusy ? "Mengalihkan ke Google..." : "Lanjutkan dengan Google"}
          </button>
          <p className="text-center text-xs text-slate-500">
            Kamu akan login dengan Google, lalu akun langsung tertaut ke mitra{" "}
            <span className="font-semibold text-slate-700">{invite.partner_name}</span>.
          </p>
          <p className="pt-1 text-center text-xs text-slate-500">
            <Link
              to={`/login?redirect=${encodeURIComponent(`/invite/${token}`)}`}
              className="font-semibold text-ocean-700 underline underline-offset-2 hover:text-ocean-900"
            >
              Masuk dengan email
            </Link>
            {IS_DEV && " · mode dev: akun demo tersedia di halaman login"}
          </p>
        </div>
      )}
    </>
  );
}
