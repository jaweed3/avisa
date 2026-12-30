import { Fish, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { AlertBanner } from "../components/ui/AlertBanner";
import { useAuthStore } from "../stores/auth.store";

const DEMO_USERS = [
  { label: "Pelelang TPI", email: "pelelang@avisa.demo", role: "pelelang" },
  { label: "Resto Bahari (Grade A)", email: "bahari@avisa.demo", role: "mitra" },
  { label: "Resto Layar (Grade A)", email: "layar@avisa.demo", role: "mitra" },
  { label: "Pengolah Pindang (Grade B)", email: "pindang@avisa.demo", role: "mitra" },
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
      void navigate(user.role === "mitra" ? "/mitra" : "/", { replace: true });
    } catch {
      // Pesan error sudah disimpan di store auth.
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:grid-cols-2">
        <div className="flex flex-col justify-between bg-ocean-800 p-8 text-white">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
                <Fish className="h-6 w-6" />
              </div>
              <div>
                <p className="text-lg font-bold tracking-tight">Avisa</p>
                <p className="text-xs text-ocean-100">Agen Alokasi Hasil Tangkapan</p>
              </div>
            </div>
            <h1 className="mt-8 text-2xl font-semibold leading-snug">
              Koordinasi alokasi tangkapan TPI cepat, transparan, dan tetap di kendali pelelang.
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-ocean-100">
              Catat hasil tangkapan lewat suara atau teks, susun alokasi berbasis kesegaran dan
              kapasitas mitra, lalu setujui penawaran sebelum terkirim.
            </p>
          </div>
          <div className="mt-8 flex items-center gap-2 rounded-xl bg-white/10 p-3 text-xs text-ocean-50">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>Autentikasi Better Auth aktif. Hak akses pelelang dan mitra dijaga server.</span>
          </div>
        </div>

        <div className="p-8">
          <h2 className="text-lg font-semibold text-slate-900">Masuk ke Avisa</h2>
          <p className="mt-1 text-sm text-slate-600">Gunakan akun pelelang atau mitra koperasi.</p>

          <form onSubmit={(e) => void submit(e)} className="mt-6 space-y-4">
            {error && <AlertBanner tone="error" message={error} onClose={clearError} />}

            <div>
              <label htmlFor="email" className="block text-sm font-medium text-slate-700">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                placeholder="pelelang@avisa.demo"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-slate-700">
                Kata Sandi
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                placeholder="Minimal 8 karakter"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-ocean-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-ocean-700 disabled:opacity-60"
            >
              {submitting ? "Memeriksa sesi..." : "Masuk"}
            </button>
          </form>

          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">
              Data Demo Sintetis (kata sandi: {DEMO_PASS})
            </p>
            <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
              {DEMO_USERS.map((item) => (
                <button
                  key={item.email}
                  type="button"
                  onClick={() => {
                    setEmail(item.email);
                    setPassword(DEMO_PASS);
                    clearError();
                  }}
                  className="rounded-lg border border-amber-200 bg-white px-2.5 py-2 text-left text-xs transition hover:border-ocean-600 hover:bg-ocean-50"
                >
                  <p className="font-semibold text-slate-900">{item.label}</p>
                  <p className="truncate text-slate-500">{item.email}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
