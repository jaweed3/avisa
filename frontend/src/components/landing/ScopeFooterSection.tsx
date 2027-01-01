import { ArrowRight, Check, ShieldCheck, XCircle } from "lucide-react";
import { WaterTransitionLink } from "../ui/WaterTransitionLink";
import { DEMO_TRANSPARENCY, SCOPE_IN, SCOPE_OUT } from "./landingData";

interface ScopeFooterSectionProps {
  isAuthenticated: boolean;
  primaryCtaTo: string;
  primaryCtaLabel: string;
}

export function ScopeFooterSection({
  isAuthenticated,
  primaryCtaTo,
  primaryCtaLabel,
}: ScopeFooterSectionProps) {
  return (
    <section id="cakupan" className="relative z-10 pb-28 pt-12 sm:pt-16">
      <div className="mx-auto max-w-6xl space-y-8 px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div
            data-anim="scope-card"
            className="rounded-2xl border border-lock-green/35 bg-ocean-900/80 p-5"
          >
            <h3 className="flex items-center gap-2 font-sans text-sm font-extrabold uppercase tracking-wide text-emerald-300">
              <Check className="h-4 w-4" />
              Di Dalam Cakupan
            </h3>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ocean-50/90">
              {SCOPE_IN.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lock-green" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div
            data-anim="scope-card"
            className="rounded-2xl border border-urgency-coral/35 bg-ocean-900/80 p-5"
          >
            <h3 className="flex items-center gap-2 font-sans text-sm font-extrabold uppercase tracking-wide text-rose-300">
              <XCircle className="h-4 w-4" />
              Di Luar Cakupan (Terkunci)
            </h3>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ocean-50/90">
              {SCOPE_OUT.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-urgency-coral" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div
            data-anim="scope-card"
            className="rounded-2xl border border-teal-bright/35 bg-ocean-900/80 p-5"
          >
            <h3 className="flex items-center gap-2 font-sans text-sm font-extrabold uppercase tracking-wide text-teal-bright">
              <ShieldCheck className="h-4 w-4" />
              Transparansi Mode Demo
            </h3>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ocean-50/90">
              {DEMO_TRANSPARENCY.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-bright" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div
          data-anim="closing-cta"
          className="flex flex-col items-start justify-between gap-5 rounded-3xl border border-ocean-200/25 bg-gradient-to-br from-ocean-600/90 to-ocean-900/95 p-7 shadow-2xl md:flex-row md:items-center"
        >
          <div>
            <h3 className="text-2xl font-extrabold tracking-[-0.02em] text-white">
              Siap Menguji Alur Lengkap Avisa?
            </h3>
            <p className="mt-1.5 max-w-xl text-sm text-ocean-100/90">
              Masuk sebagai <strong>Pelelang TPI</strong> atau salah satu akun{" "}
              <strong>Mitra demo sintetis</strong> untuk mencoba input batch, Approval Gate,
              penguncian deal, dan trace 28 tool agent.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-3">
            <a
              href="#simulator"
              className="rounded-full border border-white/25 bg-white/10 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-white/20 sm:text-sm"
            >
              Ulangi Simulasi
            </a>
            <WaterTransitionLink
              to={primaryCtaTo}
              className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-teal-bright to-lagoon-teal px-6 py-2.5 text-xs font-extrabold text-ocean-900 shadow-lg transition hover:brightness-110 sm:text-sm"
            >
              <span>{isAuthenticated ? `Buka ${primaryCtaLabel}` : "Masuk dengan Akun Demo"}</span>
              <ArrowRight className="h-4 w-4" />
            </WaterTransitionLink>
          </div>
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
