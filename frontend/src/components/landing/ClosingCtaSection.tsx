import { ArrowRight } from "lucide-react";
import { WaterTransitionLink } from "../ui/WaterTransitionLink";

interface ClosingCtaSectionProps {
  isAuthenticated: boolean;
  primaryCtaTo: string;
  primaryCtaLabel: string;
}

export function ClosingCtaSection({
  isAuthenticated,
  primaryCtaTo,
  primaryCtaLabel,
}: ClosingCtaSectionProps) {
  return (
    <section id="mulai" className="relative z-10 pb-28 pt-10 sm:pt-14">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <div
          data-anim="closing-cta"
          className="flex flex-col items-start justify-between gap-6 rounded-3xl border border-ocean-200/25 bg-gradient-to-br from-ocean-600/90 to-ocean-900/95 p-7 shadow-2xl sm:p-10 md:flex-row md:items-center"
        >
          <div>
            <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-3xl">
              Siap Rapikan Alokasi di TPI Anda?
            </h2>
            <p className="mt-2 text-sm text-ocean-100/90">
              Masuk sekarang dan kelola tangkapan harian dalam satu layar.
            </p>
          </div>
          <WaterTransitionLink
            to={primaryCtaTo}
            className="inline-flex shrink-0 items-center gap-2 rounded-full bg-gradient-to-r from-teal-bright to-lagoon-teal px-7 py-3 text-sm font-extrabold text-ocean-900 shadow-lg transition hover:brightness-110"
          >
            <span>{isAuthenticated ? `Buka ${primaryCtaLabel}` : "Mulai Pakai Avisa"}</span>
            <ArrowRight className="h-4 w-4" />
          </WaterTransitionLink>
        </div>
      </div>

      <svg
        className="pointer-events-none absolute inset-x-0 bottom-0 h-24 w-full opacity-65"
        viewBox="0 0 1440 120"
        fill="none"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path d="M0 120 L0 70 Q20 40 35 72 Q52 30 68 78 Q88 50 105 90 L130 120 Z" fill="#07315E" />
        <path d="M110 120 Q125 65 142 88 Q158 55 175 92 L195 120 Z" fill="#0B4A82" opacity="0.7" />
        <path
          d="M1260 120 Q1278 60 1295 85 Q1315 35 1335 78 Q1360 45 1385 75 Q1410 38 1440 70 L1440 120 Z"
          fill="#07315E"
        />
        <path
          d="M1160 120 Q1180 75 1198 95 Q1215 65 1235 100 L1255 120 Z"
          fill="#0D9B9E"
          opacity="0.35"
        />
        <path
          d="M0 108 C360 88 720 118 1080 96 C1260 86 1380 100 1440 94 L1440 120 L0 120 Z"
          fill="#03142B"
        />
      </svg>
    </section>
  );
}
