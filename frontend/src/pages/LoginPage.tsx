import { ArrowLeft } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { DemoAccountPicker } from "../components/auth/DemoAccountPicker";
import { LoginBackdrop } from "../components/auth/LoginBackdrop";
import { LoginBrandPanel } from "../components/auth/LoginBrandPanel";
import { AlertBanner } from "../components/ui/AlertBanner";
import { IS_DEV, USE_MOCK } from "../lib/env";
import { gsap, useGSAP } from "../lib/gsap";
import { useAuthStore } from "../stores/auth.store";
import { useBoardStore } from "../stores/board.store";
import type { AuthUser } from "../types/api";

/** Halaman tujuan setelah login sukses sesuai peran dan status tautan mitra. */
export function landingPathFor(user: AuthUser): string {
  if (user.role === "pelelang") return "/tpi/dashboard";
  return user.partnerId ? "/mitra/dashboard" : "/onboarding";
}

/** Hanya izinkan path internal (cegah open redirect lewat ?redirect=//evil.com). */
function safeRedirect(raw: string | null): string | null {
  if (!raw) return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  return raw;
}

export function LoginPage() {
  const [email, setEmail] = useState(IS_DEV ? "pelelang@avisa.demo" : "");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const { signIn, signInWithGoogle, error, clearError } = useAuthStore();
  const { health, loadHealth } = useBoardStore();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTo = safeRedirect(searchParams.get("redirect"));
  const googleEnabled = health?.google_oauth === true;
  const pageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (health === null) void loadHealth();
  }, [health, loadHealth]);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.fromTo(
          "[data-login-reveal]",
          { y: 20, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.48,
            stagger: 0.08,
            ease: "power3.out",
            clearProps: "transform,opacity",
          },
        );
      });
    },
    { scope: pageRef },
  );

  const performSignIn = async (targetEmail: string, targetPassword: string) => {
    setSubmitting(true);
    try {
      const user = await signIn(targetEmail.trim(), targetPassword);
      void navigate(redirectTo ?? landingPathFor(user), { replace: true });
    } catch {
      // Pesan error sudah disimpan di store auth.
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setSubmitting(true);
    clearError();
    try {
      await signInWithGoogle(redirectTo ?? "/continue");
      // Sukses: browser dialihkan ke halaman Google; tombol dikunci sampai pindah.
    } catch {
      setSubmitting(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    await performSignIn(email, password);
  };

  const handleQuickLogin = (pickedEmail: string, pickedPassword: string) => {
    setEmail(pickedEmail);
    setPassword(pickedPassword);
    clearError();
    void performSignIn(pickedEmail, pickedPassword);
  };

  return (
    <div
      ref={pageRef}
      className="relative flex min-h-screen flex-col items-center justify-center overflow-x-clip bg-ocean-900 px-4 py-8"
    >
      <LoginBackdrop />

      <div data-login-reveal className="relative z-10 mb-4 w-full max-w-5xl">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm backdrop-blur-md transition hover:bg-white/25"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke beranda
        </Link>
      </div>

      <div
        data-login-reveal
        className="relative z-10 grid w-full max-w-5xl overflow-hidden rounded-3xl bg-white shadow-[0_28px_70px_-15px_rgba(2,16,36,0.65)] md:grid-cols-12"
      >
        <LoginBrandPanel />

        <div className="flex flex-col justify-center p-8 md:col-span-6 lg:p-10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-extrabold tracking-[-0.02em] text-ocean-800">
              Masuk ke Avisa
            </h2>
            <div className="flex items-center gap-1.5">
              {IS_DEV && (
                <span className="rounded-full border border-ocean-200 bg-ocean-50 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-ocean-700">
                  Dev
                </span>
              )}
              {USE_MOCK && (
                <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-800">
                  Mock JSON
                </span>
              )}
            </div>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Gunakan akun pelelang TPI atau mitra koperasi untuk membuka papan kerja.
          </p>

          {error && (
            <div className="mt-4">
              <AlertBanner tone="error" message={error} onClose={clearError} />
            </div>
          )}

          {IS_DEV && <DemoAccountPicker disabled={submitting} onQuickLogin={handleQuickLogin} />}

          {googleEnabled && (
            <div className="mt-6">
              <button
                type="button"
                onClick={() => void handleGoogle()}
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
              >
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
                Masuk dengan Google
              </button>
              <div className="mt-4 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <span className="h-px flex-1 bg-slate-200" />
                atau masuk dengan email
                <span className="h-px flex-1 bg-slate-200" />
              </div>
            </div>
          )}

          <form onSubmit={(e) => void submit(e)} className="mt-6 space-y-4">
            {IS_DEV && (
              <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <span className="h-px flex-1 bg-slate-200" />
                atau masuk manual
                <span className="h-px flex-1 bg-slate-200" />
              </div>
            )}

            <div>
              <label htmlFor="email" className="block text-sm font-semibold text-slate-700">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm transition focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                placeholder={IS_DEV ? "pelelang@avisa.demo" : "nama@perusahaan.com"}
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-semibold text-slate-700">
                Kata Sandi
              </label>
              <input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm transition focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                placeholder="Minimal 8 karakter"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-gradient-to-r from-ocean-600 to-lagoon-teal px-4 py-3 text-sm font-extrabold text-white shadow-sm transition hover:brightness-105 disabled:opacity-60"
            >
              {submitting ? "Memeriksa sesi..." : "Masuk"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
