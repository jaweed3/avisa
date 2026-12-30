import { Lock, ShieldAlert, ShieldCheck } from "lucide-react";

export function LoginBrandPanel() {
  return (
    <div className="relative flex flex-col justify-between overflow-hidden bg-ocean-800 px-6 py-5 text-white md:col-span-6 md:p-8 lg:p-9">
      <img
        src="/assets/images/hero-tpi-pagi-16x9.jpg"
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover opacity-35"
      />
      <div className="absolute inset-0 bg-gradient-to-br from-ocean-900/92 via-ocean-800/82 to-lagoon-teal/78" />

      <div className="relative z-10 flex items-center justify-center md:block">
        <img
          src="/assets/brand/logo-white.svg"
          alt="Avisa — TPI Allocation Agent"
          className="h-10 w-auto md:h-11"
        />

        <div className="hidden md:block">
          <h1 className="mt-8 text-2xl font-black leading-tight tracking-tight lg:text-3xl">
            Alokasi tangkapan cepat, kendali tetap di tangan pelelang.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-ocean-100">
            Catat batch sekali lewat suara atau teks, verifikasi baca ulang, lalu kelola penawaran,
            nego, dan deal terkunci dalam satu papan kerja TPI.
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
      </div>

      <div className="relative z-10 mt-8 hidden w-fit items-center gap-2 rounded-full border border-white/20 bg-ocean-900/55 px-3.5 py-1.5 text-[11px] font-semibold text-ocean-50 backdrop-blur-sm md:inline-flex">
        <span className="h-2 w-2 rounded-full bg-teal-bright" />
        Mode Demo Sintetis · Registrasi publik dimatikan
      </div>
    </div>
  );
}
