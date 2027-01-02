import {
  Clock,
  ExternalLink,
  Fish,
  MapPin,
  MessageSquareWarning,
  Scale,
  Thermometer,
  TrendingDown,
} from "lucide-react";
import { useRef, useState } from "react";
import { gsap, useGSAP } from "../../lib/gsap";
import { IndonesiaArchipelagoMap } from "./IndonesiaArchipelagoMap";
import type { HotspotRegionId } from "./indonesiaMapPaths";
import {
  CITATIONS,
  PROBLEM_REALITIES,
  PROBLEM_STATS,
  type ProblemReality,
  type ProblemStat,
} from "./landingData";

const REALITY_ICONS: Record<ProblemReality["id"], typeof MessageSquareWarning> = {
  chat: MessageSquareWarning,
  price: Scale,
  cancel: Clock,
};

const STAT_ICONS: Record<ProblemStat["id"], typeof Fish> = {
  volume: Fish,
  temp: Thermometer,
  loss: TrendingDown,
};

export function ProblemComparisonSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const [activeRegion, setActiveRegion] = useState<HotspotRegionId>("lampung");

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.fromTo(
          '[data-anim="problem-stat"]',
          { y: 20, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.56,
            stagger: 0.09,
            ease: "power2.out",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: "[data-problem-stats]", start: "top 86%", once: true },
          },
        );
        gsap.fromTo(
          '[data-anim="problem-reality"]',
          { y: 20, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.56,
            stagger: 0.09,
            ease: "power2.out",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: "[data-problem-realities]", start: "top 88%", once: true },
          },
        );
      });
    },
    { scope: sectionRef },
  );

  return (
    <section ref={sectionRef} id="masalah" className="relative z-10 py-14 lg:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div data-anim="section-heading" className="mb-8 text-center">
          <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
            Ikan Segar Tidak Menunggu Koordinasi yang Lambat
          </h2>
          <p className="mx-auto mt-2.5 max-w-2xl text-sm leading-relaxed text-ocean-100/90">
            Dari dermaga Nusantara ke mitra sebelum mutu turun — setiap jam setelah bongkar
            menentukan kualitas dan harga jual.
          </p>
        </div>

        {/* Centerpiece: Interactive Indonesian Archipelago Map */}
        <IndonesiaArchipelagoMap activeRegion={activeRegion} onSelectRegion={setActiveRegion} />

        {/* Synchronized Row 1: 3 Field Facts with Direct Clickable Citations */}
        <div data-problem-stats className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          {PROBLEM_STATS.map((stat) => {
            const Icon = STAT_ICONS[stat.id];
            const citation = CITATIONS[stat.citationId];
            const isLinked = activeRegion === stat.regionId;

            return (
              <div key={stat.id} data-anim="problem-stat">
                <div
                  onMouseEnter={() => setActiveRegion(stat.regionId)}
                  onClick={() => setActiveRegion(stat.regionId)}
                  className={`avisa-glass-card h-full cursor-pointer rounded-2xl p-5 ${
                    isLinked ? "border-teal-bright/65 ring-1 ring-teal-bright/30" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-ocean-200/20 bg-ocean-900/55 text-teal-bright">
                      <Icon className="h-4 w-4" strokeWidth={2} />
                    </span>
                    <a
                      href={citation.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={citation.fullTitle}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 rounded-full border border-ocean-200/30 bg-ocean-900/70 px-2.5 py-1 text-[11px] font-bold text-ocean-100 transition-colors hover:border-teal-bright hover:bg-teal-bright hover:text-ocean-900"
                    >
                      <span>{citation.label}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  </div>

                  <div className="mt-3.5 flex items-baseline gap-1.5">
                    <span
                      className={`font-display text-3xl font-extrabold leading-none tracking-[-0.025em] tabular-nums ${stat.accentClass}`}
                    >
                      {stat.value}
                    </span>
                    {stat.unit && (
                      <span className="text-xs font-semibold text-ocean-100/90">{stat.unit}</span>
                    )}
                  </div>

                  <p className="mt-1.5 text-xs font-extrabold text-white">{stat.label}</p>
                  <p className="mt-1 text-xs leading-relaxed text-ocean-100/85">{stat.detail}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Synchronized Row 2: 3 Practical TPI Daily Problems Linked to Regions */}
        <div className="mt-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
            <h3 className="font-sans text-xs font-extrabold uppercase tracking-wider text-amber-300">
              Masalah Harian yang Dibereskan Avisa
            </h3>
            <p className="text-[11px] text-ocean-200/80">
              Sorot kartu untuk menandai titik wilayahnya di peta, atau klik sumber rujukan.
            </p>
          </div>

          <div data-problem-realities className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {PROBLEM_REALITIES.map((item) => {
              const Icon = REALITY_ICONS[item.id];
              const citation = CITATIONS[item.citationId];
              const isLinked = activeRegion === item.regionId;

              return (
                <div
                  key={item.id}
                  data-anim="problem-reality"
                  onMouseEnter={() => setActiveRegion(item.regionId)}
                  onClick={() => setActiveRegion(item.regionId)}
                  className={`flex cursor-pointer flex-col justify-between rounded-2xl border bg-ocean-900/55 p-4 backdrop-blur-sm transition-colors ${
                    isLinked
                      ? "border-amber-300/60 bg-ocean-800/75"
                      : "border-ocean-200/20 hover:border-ocean-200/45"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-300/30 bg-amber-400/10 text-amber-300">
                      <Icon className="h-4 w-4" strokeWidth={2} />
                    </span>
                    <div>
                      <p className="text-sm font-extrabold text-white">{item.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-ocean-100/85">{item.desc}</p>
                    </div>
                  </div>

                  <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-ocean-200/15 pt-2.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ocean-200/85">
                      <MapPin className="h-3 w-3 text-amber-300" />
                      <span>{item.regionLabel}</span>
                    </span>
                    <a
                      href={citation.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={citation.fullTitle}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-200 transition-colors hover:text-white"
                    >
                      <span>{citation.label}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
