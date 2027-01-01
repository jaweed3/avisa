import { isAxiosError } from "axios";
import { ArrowLeft, Clock, Link2, LogOut, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { AlertBanner } from "../components/ui/AlertBanner";
import { extractApiError } from "../lib/api";
import { IS_DEV } from "../lib/env";
import { acceptInvite, fetchPublicInvite } from "../lib/invites";
import { useAuthStore } from "../stores/auth.store";
import type { InviteStatus, PartnerInviteSummary } from "../types/api";

function formatWaktu(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4.5 w-4.5">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.56c2.08-1.92 3.28-4.74 3.28-8.09Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.98.66-2.23 1.06-3.72 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.05l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z"
      />
    </svg>
  );
}

const INVITE_STATUS_COPY: Record<InviteStatus, { title: string; body: string }> = {
  valid: {
    title: "Undangan Mitra Avisa",
    body: "Verifikasi akun lewat Google supaya langsung masuk ke dashboard mitra. Tidak perlu isi form panjang.",
  },
  used: {
    title: "Link undangan sudah dipakai",
    body: "Link ini sekali pakai dan sudah pernah diverifikasi. Silakan masuk biasa ke Avisa.",
  },
  expired: {
    title: "Link undangan kedaluwarsa",
    body: "Minta LPI atau pelelangan kamu mengirim link undangan baru, lalu buka lagi link tersebut.",
  },
};

/**
 * Halaman publik `/invite/:token`: dibuka mitra dari link WhatsApp.
 * Mobile-first: tampilkan undangan -> login Google -> token langsung menautkan
 * akun ke data mitra -> dashboard mitra.
 */
export function InvitePage() {
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const { user, status, bootstrap, setUser, signInWithGoogle, signOut } = useAuthStore();

  const [invite, setInvite] = useState<PartnerInviteSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const attemptedToken = useRef<string | null>(null);

  useEffect(() => {
    if (status === "idle") void bootstrap();
  }, [status, bootstrap]);

  useEffect(() => {
    let cancelled = false;
    attemptedToken.current = null;
    setLoading(true);
    setNotFound(false);
    setLoadError(null);
    setAcceptError(null);
    setInvite(null);
    fetchPublicInvite(token)
      .then((data) => {
        if (!cancelled) setInvite(data);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (isAxiosError(error) && error.response?.status === 404) setNotFound(true);
        else setLoadError(extractApiError(error));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const canAutoAccept = Boolean(
    user && invite && invite.status === "valid" && user.role !== "pelelang",
  );

  useEffect(() => {
    if (!canAutoAccept) return;
    if (attemptedToken.current === token) return;
    attemptedToken.current = token;
    let cancelled = false;
    setAccepting(true);
    setAcceptError(null);
    acceptInvite(token)
      .then((result) => {
        if (cancelled) return;
        setUser({
          id: result.user.id,
          email: result.user.email,
          name: result.user.name,
          role: result.user.role,
          partnerId: result.user.partner_id,
        });
        void navigate("/mitra/dashboard", { replace: true });
      })
      .catch((error: unknown) => {
        if (!cancelled) setAcceptError(extractApiError(error));
      })
      .finally(() => {
        if (!cancelled) setAccepting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canAutoAccept, token, navigate, setUser]);

  const handleGoogle = async () => {
    setGoogleBusy(true);
    setAcceptError(null);
    try {
      await signInWithGoogle(`/invite/${token}`);
    } catch (error: unknown) {
      setAcceptError(extractApiError(error));
      setGoogleBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    attemptedToken.current = null;
    setAcceptError(null);
  };

  const headerLeft = (
    <Link
      to="/"
      className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm backdrop-blur-md transition hover:bg-white/25"
    >
      <ArrowLeft className="h-3.5 w-3.5" />
      Beranda Avisa
    </Link>
  );

  const card = (content: ReactNode) => (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-x-clip bg-ocean-900 px-4 py-8">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(46,196,182,0.22),transparent_55%)]" />
      <div className="relative z-10 mb-4 w-full max-w-md">{headerLeft}</div>
      <div className="relative z-10 w-full max-w-md rounded-3xl bg-white p-6 shadow-[0_28px_70px_-15px_rgba(2,16,36,0.65)] sm:p-8">
        {content}
      </div>
      <p className="relative z-10 mt-5 text-center text-[11px] text-white/60">
        Avisa — agen alokasi hasil tangkapan untuk TPI, pelelangan, dan mitra.
      </p>
    </div>
  );

  if (loading) {
    return card(
      <div className="flex flex-col items-center gap-3 py-8 text-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-ocean-200 border-t-ocean-600" />
        <p className="text-sm text-slate-600">Memeriksa link undangan...</p>
      </div>,
    );
  }

  if (notFound) {
    return card(
      <div className="text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <Link2 className="h-5.5 w-5.5" />
        </div>
        <h1 className="mt-4 font-display text-lg font-bold text-ocean-900">
          Undangan tidak ditemukan
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Link undangan tidak valid atau sudah dicabut. Minta LPI kamu mengirim ulang link-nya.
        </p>
        <Link
          to="/login"
          className="mt-5 inline-flex w-full items-center justify-center rounded-xl bg-ocean-800 px-4 py-3 text-sm font-bold text-white transition hover:bg-ocean-900"
        >
          Masuk ke Avisa
        </Link>
      </div>,
    );
  }

  if (loadError || !invite) {
    return card(
      <div>
        <AlertBanner tone="error" message={loadError ?? "Undangan gagal dimuat."} />
        <Link
          to="/"
          className="mt-2 inline-flex w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          Kembali ke beranda
        </Link>
      </div>,
    );
  }

  const copy = INVITE_STATUS_COPY[invite.status];

  if (invite.status !== "valid") {
    return card(
      <div className="text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
          <Clock className="h-5.5 w-5.5" />
        </div>
        <h1 className="mt-4 font-display text-lg font-bold text-ocean-900">{copy.title}</h1>
        <p className="mt-2 text-sm text-slate-600">{copy.body}</p>
        <Link
          to={`/login?redirect=${encodeURIComponent("/mitra/dashboard")}`}
          className="mt-5 inline-flex w-full items-center justify-center rounded-xl bg-ocean-800 px-4 py-3 text-sm font-bold text-white transition hover:bg-ocean-900"
        >
          Masuk ke Avisa
        </Link>
      </div>,
    );
  }

  const isPelelang = user?.role === "pelelang";

  return card(
    <div>
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-ocean-200 bg-ocean-50 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-ocean-700">
          <ShieldCheck className="h-3.5 w-3.5" />
          Undangan Mitra
        </span>
      </div>
      <h1 className="mt-3 font-display text-xl font-bold text-ocean-900">{copy.title}</h1>
      <p className="mt-1.5 text-sm text-slate-600">{copy.body}</p>

      <dl className="mt-5 space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-sm">
        <div className="flex items-center justify-between gap-3">
          <dt className="text-slate-500">Mitra</dt>
          <dd className="text-right font-semibold text-slate-900">{invite.partner_name}</dd>
        </div>
        <div className="flex items-center justify-between gap-3">
          <dt className="text-slate-500">Berlaku sampai</dt>
          <dd className="text-right font-semibold text-slate-900">
            {formatWaktu(invite.expires_at)}
          </dd>
        </div>
        {invite.email_hint && (
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-500">Email undangan</dt>
            <dd className="text-right font-semibold text-slate-900">{invite.email_hint}</dd>
          </div>
        )}
      </dl>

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
            onClick={() => void handleSignOut()}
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
            onClick={() => void handleGoogle()}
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
    </div>,
  );
}
