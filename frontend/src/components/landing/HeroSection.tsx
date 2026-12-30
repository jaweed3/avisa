import { ArrowDown, ArrowRight } from "lucide-react";
import { Link } from "react-router";
import { HeroHarborArtwork, HeroMetricsStrip } from "./HeroHarborScene";

interface HeroSectionProps {
  isAuthenticated: boolean;
  primaryCtaTo: string;
  primaryCtaLabel: string;
}

export function HeroSection({ isAuthenticated, primaryCtaTo, primaryCtaLabel }: HeroSectionProps) {
  return (
    <section
      id="hero"
      className="avisa-sky-hero relative flex min-h-[100svh] flex-col justify-between overflow-hidden pt-16"
    >
      {/* Sky & Harbor stage */}
      <div className="relative flex flex-1 items-center overflow-hidden">
        {/* Drifting morning clouds */}
        <svg
          className="pointer-events-none absolute inset-x-0 top-6 h-48 w-full opacity-85"
          viewBox="0 0 1200 200"
          fill="none"
          preserveAspectRatio="xMidYMin slice"
          aria-hidden="true"
        >
          <g className="avisa-cloud-drift">
            <path
              d="M70 86 C85 60 125 60 140 80 C160 66 196 76 202 100 L54 100 C51 91 58 86 70 86Z"
              fill="#FFFFFF"
              fillOpacity="0.82"
            />
            <path
              d="M760 68 C780 40 828 40 848 62 C874 50 912 60 918 84 L740 84 C738 74 748 68 760 68Z"
              fill="#FFFFFF"
              fillOpacity="0.78"
            />
            <path
              d="M460 48 C475 32 505 32 518 46 C534 38 560 46 564 62 L448 62 C447 54 452 48 460 48Z"
              fill="#FFFFFF"
              fillOpacity="0.65"
            />
          </g>
        </svg>

        {/* Big coastal island, lighthouse, docked boats & approaching boat */}
        <HeroHarborArtwork />

        {/* Hero Copy left-aligned above waterline */}
        <div className="relative z-10 mx-auto w-full max-w-7xl px-4 pb-52 pt-10 sm:px-6 sm:pb-64 lg:px-8 lg:pb-36 lg:pt-6">
          <div className="max-w-xl xl:max-w-2xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-ocean-200 bg-white/85 px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-ocean-600 shadow-sm">
              <span className="h-2 w-2 animate-pulse rounded-full bg-lagoon-teal" />
              AI Agent Alokasi TPI · Human-in-the-Loop
            </div>
            <h1 className="text-3xl font-black leading-[1.05] tracking-tight text-ocean-800 sm:text-5xl lg:text-[3.25rem]">
              Jangan Biarkan Tangkapan Pagi Turun Mutu Karena Koordinasi Lambat.
            </h1>
            <p className="mt-4 max-w-lg text-sm font-medium leading-relaxed text-ocean-700 sm:text-base">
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
        </div>
      </div>

      <HeroMetricsStrip />
    </section>
  );
}
