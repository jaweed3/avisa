import { ArrowLeft, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { AlertBanner } from "../components/ui/AlertBanner";
import { useAuthStore } from "../stores/auth.store";

const DEMO_USERS = [
  { label: "Pelelang TPI", tag: "Pelelang", email: "pelelang@avisa.demo", role: "pelelang" },
  { label: "Resto Bahari", tag: "Grade A", email: "bahari@avisa.demo", role: "mitra" },
  { label: "Resto Layar", tag: "Grade A", email: "layar@avisa.demo", role: "mitra" },
  { label: "Pengolah Pindang", tag: "Grade B", email: "pindang@avisa.demo", role: "mitra" },
] as const;

const DEMO_PASS = ["demo", "1234"].join("");

export function LoginPage() {
  const [email, setEmail] = useState("pelelang@avisa.demo");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const { signIn, error, clearError } = useAuthStore();
  const navigate = useNavigate();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    try {
      const user = await signIn(email.trim(), password);
      void navigate(user.role === "mitra" ? "/mitra" : "/dashboard", { replace: true });
    } catch {
      // Pesan error sudah disimpan di store auth.
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-ocean-50 via-white to-ocean-100/70 px-4 py-8">
      <div className="mb-4 w-full max-w-5xl">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-full border border-ocean-200 bg-white/85 px-3.5 py-1.5 text-xs font-semibold text-ocean-600 shadow-sm transition hover:bg-ocean-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke beranda
        </Link>
      </div>

      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl border border-ocean-200/80 bg-white shadow-xl md:grid-cols-12">
        <div className="relative flex flex-col justify-between overflow-hidden bg-ocean-800 p-8 text-white md:col-span-6 lg:p-9">
          <img
            src="/assets/images/hero-tpi-pagi-16x9.jpg"
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-br from-ocean-900/92 via-ocean-800/82 to-lagoon-teal/78" />

          <div className="relative z-10">
            <img
              src="/assets/brand/logo-white.svg"
              alt="Avisa — TPI Allocation Agent"
              className="h-11 w-auto"
            />
            <h1 className="mt-8 text-2xl font-black leading-tight tracking-tight lg:text-3xl">
              Alokasi tangkapan cepat, kendali tetap di tangan pelelang.
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-ocean-100">
              Catat batch sekali lewat suara atau teks, verifikasi baca ulang, lalu kelola
              penawaran, nego, dan deal terkunci dalam satu papan kerja TPI.
            </p>

            <ul className="mt-6 space-y-2.5 text-xs text-ocean-50">
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white/15 text-teal-bright">
                  <ShieldCheck className="h-3.5 w-3.5" />
                </span>
                <span>Approval Gate di server mencegah penawaran terkirim sebelum izin resmi.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white/15 text-teal-bright">
                  <ShieldAlert className="h-3.5 w-3.5" />
                </span>
                <span>Klaim sepihak mitra tidak pernah menggantikan persetujuan pelelang.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white/15 text-teal-bright">
                  <Lock className="h-3.5 w-3.5" />
                </span>
                <span>Autentikasi Better Auth aktif; hak akses role dijaga ketat di backend.</span>
              </li>
            </ul>
          </div>

          <div className="relative z-10 mt-8 inline-flex w-fit items-center gap-2 rounded-full border border-white/20 bg-ocean-900/55 px-3.5 py-1.5 text-[11px] font-semibold text-ocean-50 backdrop-blur-sm">
            <span className="h-2 w-2 rounded-full bg-teal-bright" />
            Mode Demo Sintetis · Registrasi publik dimatikan
          </div>
        </div>

        <div className="flex flex-col justify-center p-8 md:col-span-6 lg:p-10">
          <h2 className="text-xl font-black tracking-tight text-ocean-800">Masuk ke Avisa</h2>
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

          <div className="mt-6 rounded-2xl border border-ocean-200/80 bg-ocean-50/75 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wide text-ocean-800">
                Isi Cepat Akun Demo Sintetis
              </p>
              <span className="rounded-md bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-ocean-600 ring-1 ring-ocean-200">
                sandi: {DEMO_PASS}
              </span>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {DEMO_USERS.map((item) => (
                <button
                  key={item.email}
                  type="button"
                  onClick={() => {
                    setEmail(item.email);
                    setPassword(DEMO_PASS);
                    clearError();
                  }}
                  className="rounded-xl border border-ocean-200/80 bg-white px-3 py-2 text-left text-xs transition hover:border-lagoon-teal hover:bg-ocean-50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-ocean-800">{item.label}</p>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        item.role === "pelelang"
                          ? "bg-ocean-100 text-ocean-800"
                          : item.tag === "Grade A"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-800"
                      }`}
                    >
                      {item.tag}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-slate-500">{item.email}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
