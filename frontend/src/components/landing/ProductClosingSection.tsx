import { ArrowRight, Globe, MessageSquareText, ShieldCheck } from "lucide-react";
import { WaterTransitionLink } from "../ui/WaterTransitionLink";
import { SeabedHorizonEdge } from "./OceanDecor";
import { PRODUCT_READINESS_HIGHLIGHTS, type ReadinessHighlight } from "./landingData";

interface ProductClosingSectionProps {
  isAuthenticated: boolean;
  primaryCtaTo: string;
  primaryCtaLabel: string;
}

const READINESS_ICONS: Record<ReadinessHighlight["id"], typeof Globe> = {
  browser: Globe,
  control: ShieldCheck,
  channel: MessageSquareText,
};

export function ProductClosingSection({
  isAuthenticated,
  primaryCtaTo,
  primaryCtaLabel,
}: ProductClosingSectionProps) {
  return (
    <section id="mulai" className="relative z-10 pb-28 pt-10 sm:pt-14">
      <div className="mx-auto max-w-6xl space-y-8 px-4 sm:px-6 lg:px-8">
        {/* 3 Compact Operational Readiness Highlights */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {PRODUCT_READINESS_HIGHLIGHTS.map((item) => {
            const Icon = READINESS_ICONS[item.id];
            return (
              <div key={item.id} data-anim="readiness-card">
                <article className="avisa-glass-card h-full rounded-2xl p-5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-teal-bright/30 bg-teal-bright/15 text-teal-bright">
                    <Icon className="h-4 w-4" strokeWidth={2} />
                  </span>
                  <h3 className="mt-3.5 text-base font-extrabold tracking-[-0.015em] text-white">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-ocean-100/90">{item.desc}</p>
                </article>
              </div>
            );
          })}
        </div>

        {/* Clean Product Closing CTA */}
        <div
          data-anim="closing-cta"
          className="flex flex-col items-start justify-between gap-5 rounded-3xl border border-ocean-200/25 bg-gradient-to-br from-ocean-600/90 to-ocean-900/95 p-7 shadow-2xl md:flex-row md:items-center"
        >
          <div>
            <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-white">
              Siap Merapikan Alokasi Tangkapan Pagi?
            </h2>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-ocean-100/90">
              Masuk sebagai <strong>Pelelang TPI</strong> atau <strong>Mitra Pembeli</strong> untuk
              langsung menjalankan pencatatan batch, Approval Gate, negosiasi terkendali, hingga
              penguncian deal.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-3">
            <WaterTransitionLink
              to="/faq"
              enableFlood
              className="rounded-full border border-white/25 bg-white/10 px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-white/20 sm:text-sm"
            >
              Baca FAQ
            </WaterTransitionLink>
            <WaterTransitionLink
              to={primaryCtaTo}
              className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-teal-bright to-lagoon-teal px-6 py-2.5 text-xs font-extrabold text-ocean-900 shadow-lg transition hover:brightness-110 sm:text-sm"
            >
              <span>{isAuthenticated ? `Buka ${primaryCtaLabel}` : "Mulai"}</span>
              <ArrowRight className="h-4 w-4" />
            </WaterTransitionLink>
          </div>
        </div>
      </div>

      <SeabedHorizonEdge />
    </section>
  );
}
