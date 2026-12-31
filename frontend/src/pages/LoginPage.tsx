import { ArrowLeft } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { DemoAccountPicker } from "../components/auth/DemoAccountPicker";
import { LoginBackdrop } from "../components/auth/LoginBackdrop";
import { LoginBrandPanel } from "../components/auth/LoginBrandPanel";
import { AlertBanner } from "../components/ui/AlertBanner";
import { USE_MOCK } from "../lib/api";
import { gsap, useGSAP } from "../lib/gsap";
import { useAuthStore } from "../stores/auth.store";

export function LoginPage() {
  const [email, setEmail] = useState("pelelang@avisa.demo");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const { signIn, error, clearError } = useAuthStore();
  const navigate = useNavigate();
  const pageRef = useRef<HTMLDivElement>(null);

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

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    try {
      const user = await signIn(email.trim(), password);
      void navigate(user.role === "mitra" ? "/mitra/dashboard" : "/tpi/dashboard", {
        replace: true,
      });
    } catch {
      // Pesan error sudah disimpan di store auth.
    } finally {
      setSubmitting(false);
    }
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
            {USE_MOCK && (
              <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-800">
                Mock JSON
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Gunakan akun pelelang TPI atau mitra koperasi untuk membuka papan kerja.
          </p>

          <form onSubmit={(e) => void submit(e)} className="mt-6 space-y-4">
            {error && <AlertBanner tone="error" message={error} onClose={clearError} />}

            <div>
              <label htmlFor="email" className="block text-sm font-semibold text-slate-700">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm transition focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                placeholder="pelelang@avisa.demo"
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

          <DemoAccountPicker
            onPick={(pickedEmail, pickedPassword) => {
              setEmail(pickedEmail);
              setPassword(pickedPassword);
              clearError();
            }}
          />
        </div>
      </div>
    </div>
  );
}
