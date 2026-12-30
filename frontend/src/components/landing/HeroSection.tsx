import { ArrowDown, ArrowRight, Clock, Cpu, Lock, Mic, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";

interface HeroSectionProps {
  isAuthenticated: boolean;
  primaryCtaTo: string;
  primaryCtaLabel: string;
}

function formatClock(totalSeconds: number): string {
  const h = String(Math.floor(totalSeconds / 3600)).padStart(2, "0");
  const m = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, "0");
  const s = String(totalSeconds % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

export function HeroSection({ isAuthenticated, primaryCtaTo, primaryCtaLabel }: HeroSectionProps) {
  const [countdown, setCountdown] = useState(1 * 3600 + 42 * 60 + 18);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 6138));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <section
      id="hero"
      className="avisa-sky-hero relative flex min-h-[100svh] flex-col justify-between overflow-hidden pt-16"
    >
      <svg
        className="pointer-events-none absolute inset-x-0 top-4 h-44 w-full opacity-85"
        viewBox="0 0 1200 200"
        fill="none"
        preserveAspectRatio="xMidYMin slice"
        aria-hidden="true"
      >
        <g className="avisa-cloud-drift">
          <path
            d="M80 90 C95 65 135 65 150 85 C170 72 205 82 210 105 L65 105 C62 96 68 90 80 90Z"
            fill="#FFFFFF"
            fillOpacity="0.78"
          />
          <path
            d="M920 75 C940 48 985 48 1005 70 C1030 58 1068 68 1074 92 L900 92 C898 82 908 75 920 75Z"
            fill="#FFFFFF"
            fillOpacity="0.76"
          />
          <path
            d="M560 50 C575 34 605 34 618 48 C634 40 660 48 664 64 L548 64 C547 56 552 50 560 50Z"
            fill="#FFFFFF"
            fillOpacity="0.62"
          />
        </g>
        <g className="avisa-gull-glide">
          <path
            d="M780 98 Q787 90 794 98 Q801 90 808 98"
            stroke="#1674B8"
            strokeWidth="2"
            strokeLinecap="round"
            fill="none"
            opacity="0.65"
          />
          <path
            d="M825 112 Q830 106 835 112 Q840 106 845 112"
            stroke="#1674B8"
            strokeWidth="1.8"
            strokeLinecap="round"
            fill="none"
            opacity="0.5"
          />
        </g>
      </svg>

      <div className="relative z-10 flex flex-1 items-center py-10 lg:py-8">
        <div className="mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-8">
          <div className="lg:col-span-6">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-ocean-200 bg-white/85 px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-ocean-600 shadow-sm">
              <span className="h-2 w-2 animate-pulse rounded-full bg-lagoon-teal" />
              AI Agent Alokasi TPI · Human-in-the-Loop
            </div>
            <h1 className="text-3xl font-black leading-[1.06] tracking-tight text-ocean-800 sm:text-4xl lg:text-5xl">
              Jangan Biarkan Tangkapan Pagi Turun Mutu Karena Koordinasi Lambat.
            </h1>
            <p className="mt-4 max-w-xl text-sm font-medium leading-relaxed text-ocean-700 sm:text-base">
              Pelelang di TPI cukup input batch sekali lewat ketik atau suara—dengan konfirmasi baca
              ulang sebelum jalan. <strong>Avisa</strong> menyusun alokasi sesuai kesegaran dan
              kapasitas mitra, menunggu <strong>Approval Gate</strong> pelelang, lalu menangani
              penawaran, nego, kunci deal, sampai redistribusi saat mitra diam.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                to={primaryCtaTo}
                className="inline-flex items-center gap-2 rounded-full bg-ocean-600 px-6 py-3 text-xs font-extrabold text-white shadow-md transition hover:bg-ocean-700 sm:text-sm"
              >
                <span>
                  {isAuthenticated
                    ? `Buka ${primaryCtaLabel}`
                    : "Masuk ke Papan Operasi / Portal Mitra"}
                </span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#simulator"
                className="inline-flex items-center gap-2 rounded-full border border-lagoon-teal/40 bg-white/90 px-5 py-3 text-xs font-extrabold text-ocean-600 shadow-sm transition hover:bg-white sm:text-sm"
              >
                <span>Coba Simulasi Guardrail</span>
                <ArrowDown className="h-4 w-4 text-lagoon-teal" />
              </a>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="avisa-float-slow overflow-hidden rounded-3xl border-2 border-white bg-ocean-800 shadow-2xl">
              <img
                src="/assets/images/hero-tpi-pagi-16x9.jpg"
                alt="Ilustrasi operasional dermaga TPI pagi hari"
                className="h-56 w-full object-cover sm:h-72 lg:h-[310px]"
              />
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ocean-200/25 bg-ocean-900/95 px-4 py-3.5">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-teal-bright/35 bg-lagoon-teal/25 text-teal-bright">
                    <Mic className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-ocean-200">
                      Contoh Batch Demo · Baca Ulang Terkonfirmasi
                    </p>
                    <p className="text-xs font-extrabold text-white sm:text-sm">
                      120 kg Tongkol A → Resto/Pasar · 45 kg Cakalang B → Pengolah
                    </p>
                  </div>
                </div>
                <span
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-400/20 px-3 py-1 font-mono text-xs font-bold text-amber-200"
                  title="Ilustrasi sisa waktu kesegaran batch"
                >
                  <Clock className="h-3.5 w-3.5" />
                  {formatClock(countdown)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Horizon wave transition + ocean edge marker */}
      <div className="relative z-10 w-full">
        <svg
          className="pointer-events-none block h-16 w-full sm:h-20"
          viewBox="0 0 1440 120"
          fill="none"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <g className="avisa-boat-bob" transform="translate(1150, 22)">
            <polygon points="28,0 28,44 6,44" fill="#1674B8" />
            <polygon points="32,8 32,44 50,44" fill="#0B4F8A" />
            <path d="M2,48 L56,48 L48,56 L8,56 Z" fill="#062C56" />
          </g>
          <g transform="translate(1310, 28)">
            <path d="M16,54 Q30,36 50,42 L58,60 L10,60 Z" fill="#0D9B9E" opacity="0.82" />
            <rect x="29" y="16" width="7" height="26" rx="1" fill="#E2F3FC" />
            <rect x="28" y="12" width="9" height="4" fill="#0B4F8A" />
            <polygon points="32.5,7 27,12 38,12" fill="#EA5D4A" />
          </g>
          <path
            className="avisa-wave-drift"
            d="M-30 68 C180 42 340 88 540 64 C740 40 920 88 1120 60 C1260 44 1360 62 1480 54 L1480 120 L-30 120 Z"
            fill="#2A8FD1"
            fillOpacity="0.72"
          />
          <path
            className="avisa-wave-reverse"
            d="M-30 82 C220 104 420 58 680 80 C920 102 1140 60 1480 84 L1480 120 L-30 120 Z"
            fill="#1674B8"
          />
          <path
            d="M0 94 C260 76 520 112 820 90 C1060 72 1280 104 1440 90 L1440 120 L0 120 Z"
            fill="#1063A6"
          />
        </svg>

        <div id="hero-ocean-edge" className="border-t border-ocean-200/15 bg-[#1063A6] py-4">
          <div className="mx-auto grid max-w-7xl grid-cols-1 gap-3 px-4 sm:grid-cols-3 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 rounded-2xl border border-ocean-200/25 bg-ocean-600/80 px-4 py-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ocean-bright text-white">
                <Cpu className="h-4 w-4" />
              </span>
              <div>
                <strong className="block text-sm leading-tight text-white">
                  14 Tool Agent Terukur
                </strong>
                <span className="text-xs text-ocean-100">
                  Goal, thinking &amp; tool call tersimpan di trace
                </span>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-2xl border border-teal-bright/35 bg-ocean-600/80 px-4 py-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lagoon-teal text-white">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div>
                <strong className="block text-sm leading-tight text-white">
                  Approval Gate di Server
                </strong>
                <span className="text-xs text-ocean-100">
                  Harga, batas nego &amp; izin dikunci kode backend
                </span>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-2xl border border-lock-green/35 bg-ocean-600/80 px-4 py-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lock-green text-white">
                <Lock className="h-4 w-4" />
              </span>
              <div>
                <strong className="block text-sm leading-tight text-white">
                  Kunci Deal Transaksional
                </strong>
                <span className="text-xs text-ocean-100">
                  Reservasi DB mencegah satu batch terjual ganda
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
