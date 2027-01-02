import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Globe,
  PackageCheck,
  Scale,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { WaterTransitionLink } from "../ui/WaterTransitionLink";
import { SeabedHorizonEdge } from "./OceanDecor";
import {
  DEMO_TRANSPARENCY,
  IMPACT_INDICATORS,
  SCOPE_IN,
  SCOPE_OUT,
  SUSTAINABILITY_POINTS,
} from "./landingData";

interface ScopeFooterSectionProps {
  isAuthenticated: boolean;
  primaryCtaTo: string;
  primaryCtaLabel: string;
}

const IMPACT_ICONS = [Clock, PackageCheck, Scale, ShieldCheck] as const;

export function ScopeFooterSection({
  isAuthenticated,
  primaryCtaTo,
  primaryCtaLabel,
}: ScopeFooterSectionProps) {
  return (
    <section id="dampak" className="relative z-10 pb-28 pt-16 sm:pt-20">
      <div className="mx-auto max-w-6xl space-y-10 px-4 sm:px-6 lg:px-8">
        {/* Impact Benchmarks (§F Proposal) */}
        <div>
          <div data-anim="section-heading" className="mb-8 text-center">
            <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
              Indikator Dampak &amp; Keberlanjutan
            </h2>
            <p className="mx-auto mt-2.5 max-w-2xl text-sm leading-relaxed text-ocean-100/90">
              Pengujian saat ini memakai data sintetis. Keempat metrik berikut adalah tolok ukur
              yang akan dievaluasi pada uji lapangan, bukan klaim hasil lapangan.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {IMPACT_INDICATORS.map((item, idx) => {
              const Icon = IMPACT_ICONS[idx] ?? ShieldCheck;
              return (
                <article
                  key={item.title}
                  data-anim="impact-card"
                  className="avisa-glass-card flex flex-col justify-between rounded-2xl p-5"
                >
                  <div>
                    <Icon className="h-7 w-7 text-teal-bright" strokeWidth={1.75} />
                    <h3 className="mt-3 text-base font-extrabold tracking-[-0.015em] text-white">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-ocean-100/90">
                      {item.measure}
                    </p>
                  </div>
                  <p className="mt-4 font-sans text-[11px] font-semibold text-emerald-300">
                    {item.note}
                  </p>
                </article>
              );
            })}
          </div>

          <div
            data-anim="impact-card"
            className="mt-4 rounded-2xl border border-ocean-200/20 bg-ocean-900/65 p-5 sm:p-6"
          >
            <div className="flex items-center gap-2 font-sans text-xs font-extrabold uppercase tracking-wider text-teal-bright">
              <Globe className="h-4 w-4 shrink-0" />
              Kesiapan Pakai &amp; Keberlanjutan
            </div>
            <ul className="mt-3 grid grid-cols-1 gap-2.5 text-xs leading-relaxed text-ocean-50/90 md:grid-cols-3 md:gap-5">
              {SUSTAINABILITY_POINTS.map((pt) => (
                <li key={pt} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-bright" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Locked Scope & Demo Transparency */}
        <div id="cakupan" className="grid grid-cols-1 gap-5 lg:grid-cols-3">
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

        {/* Closing CTA */}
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
              <strong>Mitra demo sintetis</strong> untuk mencoba pencatatan batch, Approval Gate,
              penguncian deal, dan trace 28 tool agent.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-3">
            <WaterTransitionLink
              to="/faq"
              enableFlood
              className="rounded-full border border-white/25 bg-white/10 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-white/20 sm:text-sm"
            >
              Baca FAQ
            </WaterTransitionLink>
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

      <SeabedHorizonEdge />
    </section>
  );
}
