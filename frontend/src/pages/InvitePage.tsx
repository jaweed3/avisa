import { isAxiosError } from "axios";
import { Clock, Link2, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { InviteAcceptActions } from "../components/invite/InviteAcceptActions";
import { InviteDetails } from "../components/invite/InviteDetails";
import { InviteNotice } from "../components/invite/InviteNotice";
import { InviteShell } from "../components/invite/InviteShell";
import { AlertBanner } from "../components/ui/AlertBanner";
import { extractApiError } from "../lib/api";
import { acceptInvite, fetchPublicInvite } from "../lib/invites";
import { useAuthStore } from "../stores/auth.store";
import type { InviteStatus, PartnerInviteSummary } from "../types/api";

const STATUS_COPY: Record<InviteStatus, { title: string; body: string }> = {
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

  // Kembali dari halaman Google lewat tombol Back (bfcache) tidak boleh menyisakan
  // tombol dalam status sibuk.
  useEffect(() => {
    const handlePageShow = () => {
      setGoogleBusy(false);
      setAccepting(false);
    };
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, []);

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
    if (!canAutoAccept || attemptedToken.current === token) return;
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

  if (loading) {
    return (
      <InviteShell>
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-ocean-200 border-t-ocean-600" />
          <p className="text-sm text-slate-600">Memeriksa link undangan...</p>
        </div>
      </InviteShell>
    );
  }

  if (notFound) {
    return (
      <InviteShell>
        <InviteNotice
          icon={Link2}
          tone="rose"
          title="Undangan tidak ditemukan"
          body="Link undangan tidak valid atau sudah dicabut. Minta LPI kamu mengirim ulang link-nya."
          actionTo="/login"
          actionLabel="Masuk ke Avisa"
        />
      </InviteShell>
    );
  }

  if (loadError || !invite) {
    return (
      <InviteShell>
        <AlertBanner tone="error" message={loadError ?? "Undangan gagal dimuat."} />
        <Link
          to="/"
          className="mt-2 inline-flex w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          Kembali ke beranda
        </Link>
      </InviteShell>
    );
  }

  const copy = STATUS_COPY[invite.status];

  if (invite.status !== "valid") {
    return (
      <InviteShell>
        <InviteNotice
          icon={Clock}
          tone="amber"
          title={copy.title}
          body={copy.body}
          actionTo={`/login?redirect=${encodeURIComponent("/mitra/dashboard")}`}
          actionLabel="Masuk ke Avisa"
        />
      </InviteShell>
    );
  }

  return (
    <InviteShell>
      <span className="inline-flex items-center gap-1.5 rounded-full border border-ocean-200 bg-ocean-50 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-ocean-700">
        <ShieldCheck className="h-3.5 w-3.5" />
        Undangan Mitra
      </span>
      <h1 className="mt-3 font-display text-xl font-bold text-ocean-900">{copy.title}</h1>
      <p className="mt-1.5 text-sm text-slate-600">{copy.body}</p>

      <InviteDetails invite={invite} />
      <InviteAcceptActions
        token={token}
        invite={invite}
        isPelelang={user?.role === "pelelang"}
        accepting={accepting}
        googleBusy={googleBusy}
        acceptError={acceptError}
        onGoogle={() => void handleGoogle()}
        onSignOut={() => void handleSignOut()}
      />
    </InviteShell>
  );
}
