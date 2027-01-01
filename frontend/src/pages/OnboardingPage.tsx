import { ArrowRight, Link2, LogOut } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { AlertBanner } from "../components/ui/AlertBanner";
import { useAuthStore } from "../stores/auth.store";

/** Ambil token undangan dari tempelan link penuh (`.../invite/<token>`) atau token polos. */
function extractInviteToken(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  const match = value.match(/\/invite\/([A-Za-z0-9_-]+)/);
  if (match?.[1]) return match[1];
  if (/^[A-Za-z0-9_-]{16,}$/.test(value)) return value;
  return null;
}

/**
 * Halaman `/onboarding`: akun sudah login (biasanya lewat Google) tetapi belum
 * tertaut ke data mitra mana pun. Pengguna cukup menempelkan link undangan dari LPI.
 */
export function OnboardingPage() {
  const navigate = useNavigate();
  const { user, status, bootstrap, signOut } = useAuthStore();
  const [rawLink, setRawLink] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === "idle") void bootstrap();
  }, [status, bootstrap]);

  useEffect(() => {
    if (status !== "authenticated" || !user) return;
    if (user.role === "pelelang") {
      void navigate("/tpi/dashboard", { replace: true });
      return;
    }
    if (user.partnerId) {
      void navigate("/mitra/dashboard", { replace: true });
    }
  }, [status, user, navigate]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const token = extractInviteToken(rawLink);
    if (!token) {
      setError("Link undangan tidak dikenali. Tempel link lengkap dari WhatsApp LPI kamu.");
      return;
    }
    setError(null);
    void navigate(`/invite/${token}`);
  };

  const handleSignOut = async () => {
    await signOut();
    void navigate("/login", { replace: true });
  };

  if (status === "idle" || status === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Memuat sesi Avisa...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-ocean-900 px-4 py-8">
        <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
          <h1 className="font-display text-xl font-bold text-ocean-900">Masuk dulu, ya</h1>
          <p className="mt-2 text-sm text-slate-600">
            Halaman ini untuk menautkan akun ke data mitra lewat link undangan dari LPI.
          </p>
          <Link
            to="/login?redirect=%2Fonboarding"
            className="mt-5 flex w-full items-center justify-center rounded-xl bg-ocean-800 px-4 py-3 text-sm font-bold text-white transition hover:bg-ocean-900"
          >
            Masuk ke Avisa
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-ocean-900 px-4 py-8">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-[0_28px_70px_-15px_rgba(2,16,36,0.65)] sm:p-8">
        <div className="flex items-center gap-2 text-ocean-700">
          <Link2 className="h-4 w-4" />
          <span className="text-[11px] font-bold uppercase tracking-wider">Onboarding Mitra</span>
        </div>
        <h1 className="mt-2 font-display text-xl font-bold text-ocean-900">
          Akun kamu belum tertaut ke mitra
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Halo <span className="font-semibold text-slate-800">{user.name || user.email}</span>.
          Minta link undangan ke LPI/pelelangan kamu, lalu tempel di bawah ini supaya akun langsung
          masuk ke dashboard mitra.
        </p>

        {error && (
          <div className="mt-4">
            <AlertBanner tone="error" message={error} onClose={() => setError(null)} />
          </div>
        )}

        <form onSubmit={submit} className="mt-5 space-y-3">
          <label htmlFor="invite-link" className="block text-sm font-semibold text-slate-700">
            Link undangan dari WhatsApp
          </label>
          <textarea
            id="invite-link"
            rows={3}
            value={rawLink}
            onChange={(e) => setRawLink(e.target.value)}
            placeholder="https://avisa.wedjaw.my.id/invite/..."
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm transition focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
          />
          <button
            type="submit"
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-ocean-600 to-lagoon-teal px-4 py-3 text-sm font-extrabold text-white shadow-sm transition hover:brightness-105"
          >
            Lanjutkan verifikasi
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          <LogOut className="h-4 w-4" />
          Keluar
        </button>
      </div>
    </div>
  );
}
