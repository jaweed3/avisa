import { ArrowLeft } from "lucide-react";
import { Suspense, lazy, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { LoginBackdrop } from "../components/auth/LoginBackdrop";
import { LoginBrandPanel } from "../components/auth/LoginBrandPanel";
import { AlertBanner } from "../components/ui/AlertBanner";
import { GoogleMark } from "../components/ui/GoogleMark";
import { IS_DEV, USE_MOCK } from "../lib/env";
import { gsap, useGSAP } from "../lib/gsap";
import { landingPathFor, safeRedirect } from "../lib/navigation";
import { useAuthStore } from "../stores/auth.store";
import { useBoardStore } from "../stores/board.store";

const DEV_DEMO_PICKER_ENABLED = import.meta.env.VITE_APP_ENV === "dev" || import.meta.env.DEV;
const DemoAccountPicker = DEV_DEMO_PICKER_ENABLED
  ? lazy(() =>
      import("../components/auth/DemoAccountPicker").then((mod) => ({
        default: mod.DemoAccountPicker,
      })),
    )
  : null;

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
  const passwordInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (health === null) void loadHealth();
  }, [health, loadHealth]);

  // Kembali dari halaman Google lewat tombol Back (bfcache) tidak boleh menyisakan
  // tombol dalam status sibuk/terkunci.
  useEffect(() => {
    const handlePageShow = () => setSubmitting(false);
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, []);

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

  const handleSelectEmail = (pickedEmail: string) => {
    setEmail(pickedEmail);
    clearError();
    passwordInputRef.current?.focus();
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

          {DemoAccountPicker && (
            <Suspense fallback={null}>
              <DemoAccountPicker disabled={submitting} onSelectEmail={handleSelectEmail} />
            </Suspense>
          )}

          {googleEnabled && (
            <div className="mt-6">
              <button
                type="button"
                onClick={() => void handleGoogle()}
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
              >
                <GoogleMark />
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
                ref={passwordInputRef}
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
