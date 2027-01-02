import {
  Bot,
  Check,
  Fish,
  Gauge,
  Lock,
  MessageSquareCheck,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { useRef, useState } from "react";
import { gsap, ScrollTrigger, useGSAP } from "../../lib/gsap";
import { LOOP_PILLARS, type LoopPillar } from "./landingData";
import { SubmarineArtwork } from "./SubmarineArtwork";

const PILLAR_ICONS = [Fish, MessageSquareCheck, Lock, RefreshCw] as const;

const PILLAR_GLOW_CLASSES = [
  "border-teal-bright/65 shadow-[0_0_34px_-10px_rgba(22,184,179,0.5)]",
  "border-amber-300/65 shadow-[0_0_34px_-10px_rgba(251,191,36,0.42)]",
  "border-emerald-400/65 shadow-[0_0_34px_-10px_rgba(87,185,86,0.45)]",
  "border-rose-400/65 shadow-[0_0_34px_-10px_rgba(251,113,133,0.42)]",
] as const;

const DESKTOP_S_PATH =
  "M 118 58 C 118 118, 68 122, 68 180 C 68 352, 168 368, 168 540 C 168 712, 68 728, 68 900 C 68 1072, 168 1088, 168 1260 C 168 1332, 118 1340, 118 1390";

const DESKTOP_NODES = [
  { leftPct: (68 / 236) * 100, topPct: 12.5 },
  { leftPct: (168 / 236) * 100, topPct: 37.5 },
  { leftPct: (68 / 236) * 100, topPct: 62.5 },
  { leftPct: (168 / 236) * 100, topPct: 87.5 },
] as const;

function PillarTelemetryWidget({ pillar, index }: { pillar: LoopPillar; index: number }) {
  if (index === 0) {
    return (
      <div className="mt-4 rounded-xl border border-teal-bright/30 bg-ocean-900/65 p-3">
        <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
          <span className="inline-flex items-center gap-1.5 text-teal-200">
            <Bot className="h-3.5 w-3.5 text-teal-bright" />
            <span>{pillar.telemetryTitle}</span>
          </span>
          <span className="text-teal-bright tabular-nums">84% segar</span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-ocean-800">
          <div className="h-full w-[84%] rounded-full bg-gradient-to-r from-lagoon-teal to-teal-bright" />
        </div>
        <p className="mt-1.5 text-[11px] text-ocean-100/80 tabular-nums">
          {pillar.telemetryDetail}
        </p>
      </div>
    );
  }

  if (index === 1) {
    return (
      <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-amber-300/30 bg-ocean-900/65 p-3">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-200">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span>{pillar.telemetryTitle}</span>
          </span>
          <p className="mt-0.5 text-[11px] text-ocean-100/80 tabular-nums">
            {pillar.telemetryDetail}
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-amber-300/40 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-amber-200">
          Terkendali
        </span>
      </div>
    );
  }

  if (index === 2) {
    return (
      <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-400/30 bg-ocean-900/65 p-3">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-200">
            <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
            <span>{pillar.telemetryTitle}</span>
          </span>
          <p className="mt-0.5 text-[11px] text-ocean-100/80 tabular-nums">
            {pillar.telemetryDetail}
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-emerald-300/45 bg-emerald-400/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-emerald-200">
          Atomik
        </span>
      </div>
    );
  }

  return (
    <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-rose-300/30 bg-ocean-900/65 p-3">
      <div className="min-w-0">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-rose-200">
          <RefreshCw className="h-3.5 w-3.5 shrink-0 text-rose-300" />
          <span>{pillar.telemetryTitle}</span>
        </span>
        <p className="mt-0.5 text-[11px] text-ocean-100/80 tabular-nums">
          {pillar.telemetryDetail}
        </p>
      </div>
      <span className="shrink-0 rounded-full border border-rose-300/40 bg-rose-400/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-rose-200">
        Siaga
      </span>
    </div>
  );
}

function PillarStationCard({
  pillar,
  index,
  isActive,
  onFocus,
}: {
  pillar: LoopPillar;
  index: number;
  isActive: boolean;
  onFocus: () => void;
}) {
  const Icon = PILLAR_ICONS[index] ?? Fish;
  const glowClass = PILLAR_GLOW_CLASSES[index] ?? PILLAR_GLOW_CLASSES[0];

  return (
    <div data-anim="pillar-card" data-pilar-num={pillar.num}>
      <article
        onMouseEnter={onFocus}
        className={`rounded-3xl border bg-gradient-to-br from-[#0e4d86]/78 via-[#073461]/86 to-[#052347]/92 p-5 backdrop-blur-md transition-colors duration-300 sm:p-6 ${
          isActive
            ? glowClass
            : "border-ocean-200/22 shadow-[0_18px_40px_-18px_rgba(2,16,36,0.68)] hover:border-ocean-200/45"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide ${pillar.badgeClass}`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>
              {pillar.num} · {pillar.code}
            </span>
          </span>
          <span className="text-[11px] font-bold text-ocean-200/80 tabular-nums">
            {pillar.depthLabel} · {pillar.zoneLabel}
          </span>
        </div>

        <h3 className="mt-3 text-lg font-extrabold leading-snug tracking-[-0.015em] text-white sm:text-xl">
          {pillar.title}
        </h3>
        <p className="mt-1.5 text-xs leading-relaxed text-ocean-100/90 sm:text-sm">
          {pillar.summary}
        </p>

        <ul className="mt-3.5 flex flex-wrap gap-2">
          {pillar.chips.map((chip) => (
            <li
              key={chip}
              className="inline-flex items-center gap-1.5 rounded-xl border border-ocean-200/18 bg-ocean-900/55 px-2.5 py-1.5 text-[11px] font-semibold text-ocean-50/95"
            >
              <Check className={`h-3.5 w-3.5 shrink-0 ${pillar.accentClass}`} strokeWidth={2.5} />
              <span>{chip}</span>
            </li>
          ))}
        </ul>

        <PillarTelemetryWidget pillar={pillar} index={index} />
      </article>
    </div>
  );
}

export function PillarsSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const desktopStageRef = useRef<HTMLDivElement>(null);
  const mobileStageRef = useRef<HTMLDivElement>(null);
  const depthValueRef = useRef<HTMLSpanElement>(null);
  const activeIndexRef = useRef(0);
  const [activeIndex, setActiveIndex] = useState(0);

  const syncDepthReadout = (progress: number) => {
    const depthMeters = Math.round(15 + progress * 85);
    if (depthValueRef.current) {
      depthValueRef.current.textContent = `-${depthMeters}m`;
    }
    const nextIndex = progress < 0.24 ? 0 : progress < 0.54 ? 1 : progress < 0.8 ? 2 : 3;
    if (nextIndex !== activeIndexRef.current) {
      activeIndexRef.current = nextIndex;
      setActiveIndex(nextIndex);
    }
  };

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      // Reduced motion: dock submarine cleanly and reveal full path immediately
      mm.add("(prefers-reduced-motion: reduce)", () => {
        gsap.set("[data-dive-wake]", { drawSVG: "100%" });
        gsap.set("[data-mobile-wake]", { scaleY: 1 });
        if (desktopStageRef.current) {
          gsap.set("[data-sub-desktop]", {
            motionPath: {
              path: "#avisa-dive-path",
              align: "#avisa-dive-path",
              alignOrigin: [0.5, 0.5],
              start: 0.08,
              end: 0.08,
            },
          });
        }
      });

      // Desktop (lg+): S-curve MotionPath submarine + DrawSVG wake + dynamic heading toward active card
      mm.add("(min-width: 1024px) and (prefers-reduced-motion: no-preference)", () => {
        const stage = desktopStageRef.current;
        if (!stage) return;

        const subEl = stage.querySelector<HTMLElement>("[data-sub-desktop]");
        const flipEl = stage.querySelector<HTMLElement>("[data-sub-flip]");
        const tiltEl = stage.querySelector<HTMLElement>("[data-sub-tilt]");
        const wakeEl = stage.querySelector<SVGPathElement>("[data-dive-wake]");

        let facing = -1;
        if (flipEl) {
          gsap.set(flipEl, { scaleX: -1 });
        }

        if (subEl && wakeEl) {
          gsap.set(wakeEl, { drawSVG: "0%" });

          const diveTl = gsap.timeline({
            scrollTrigger: {
              trigger: stage,
              start: "top 62%",
              end: "bottom 58%",
              scrub: 0.65,
              invalidateOnRefresh: true,
              onUpdate: (self) => {
                const p = self.progress;
                syncDepthReadout(p);

                // Face left for Station 01 (left) & 03 (left), right for Station 02 (right) & 04 (right)
                const desiredFacing = p < 0.22 || (p >= 0.52 && p < 0.78) ? -1 : 1;
                if (flipEl && desiredFacing !== facing) {
                  facing = desiredFacing;
                  gsap.to(flipEl, {
                    scaleX: desiredFacing,
                    duration: 0.36,
                    ease: "power2.out",
                    overwrite: "auto",
                  });
                }

                // Subtle dive pitch angle without ever inverting periscope
                if (tiltEl) {
                  const velocityTilt = Math.sin(p * Math.PI * 3.5) * 9;
                  gsap.to(tiltEl, {
                    rotation: velocityTilt,
                    duration: 0.3,
                    ease: "power1.out",
                    overwrite: "auto",
                  });
                }
              },
            },
          });

          diveTl
            .to(
              subEl,
              {
                motionPath: {
                  path: "#avisa-dive-path",
                  align: "#avisa-dive-path",
                  alignOrigin: [0.5, 0.5],
                  autoRotate: false,
                },
                ease: "none",
              },
              0,
            )
            .to(wakeEl, { drawSVG: "100%", ease: "none" }, 0);
        }

        // Card entrances (explicit fromTo for StrictMode safety)
        gsap.utils.toArray<HTMLElement>('[data-anim="pillar-card"]', stage).forEach((card, i) => {
          gsap.fromTo(
            card,
            { x: i % 2 === 0 ? -24 : 24, y: 16, opacity: 0 },
            {
              x: 0,
              y: 0,
              opacity: 1,
              duration: 0.62,
              ease: "power3.out",
              clearProps: "transform,opacity",
              scrollTrigger: { trigger: card, start: "top 86%", once: true },
            },
          );
        });
      });

      // Mobile / Tablet (< lg): Clean left-rail vertical submarine descent
      mm.add("(max-width: 1023px) and (prefers-reduced-motion: no-preference)", () => {
        const mStage = mobileStageRef.current;
        if (!mStage) return;

        const mSub = mStage.querySelector<HTMLElement>("[data-sub-mobile]");
        const mWake = mStage.querySelector<HTMLElement>("[data-mobile-wake]");

        if (mSub && mWake) {
          gsap.set(mWake, { scaleY: 0, transformOrigin: "top center" });

          const travelDistance = () => Math.max(120, mStage.offsetHeight - 86);

          gsap.to(mSub, {
            y: travelDistance,
            ease: "none",
            scrollTrigger: {
              trigger: mStage,
              start: "top 65%",
              end: "bottom 65%",
              scrub: 0.55,
              invalidateOnRefresh: true,
              onUpdate: (self) => syncDepthReadout(self.progress),
            },
          });

          gsap.to(mWake, {
            scaleY: 1,
            ease: "none",
            scrollTrigger: {
              trigger: mStage,
              start: "top 65%",
              end: "bottom 65%",
              scrub: 0.55,
            },
          });
        }

        gsap.utils.toArray<HTMLElement>('[data-anim="pillar-card"]', mStage).forEach((card) => {
          gsap.fromTo(
            card,
            { y: 20, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.55,
              ease: "power2.out",
              clearProps: "transform,opacity",
              scrollTrigger: { trigger: card, start: "top 88%", once: true },
            },
          );
        });
      });

      ScrollTrigger.refresh();
    },
    { scope: sectionRef },
  );

  const jumpToStation = (index: number) => {
    setActiveIndex(index);
    activeIndexRef.current = index;
    const num = LOOP_PILLARS[index]?.num;
    if (!num) return;
    const targets = sectionRef.current?.querySelectorAll<HTMLElement>(`[data-pilar-num="${num}"]`);
    const visibleTarget = targets
      ? Array.from(targets).find((el) => el.offsetParent !== null)
      : null;
    visibleTarget?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const activePillar: LoopPillar = LOOP_PILLARS[activeIndex] ?? LOOP_PILLARS[0]!;

  return (
    <section ref={sectionRef} id="alur" className="relative z-10 pb-16 pt-10 sm:pb-20 sm:pt-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div data-anim="section-heading" className="mb-7 text-center">
          <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
            Empat Pilar Alur Avisa di Dermaga
          </h2>
          <p className="mx-auto mt-2.5 max-w-2xl text-sm leading-relaxed text-ocean-100/90">
            Ikuti misi selam dari bongkar tangkapan hingga adaptasi stok — ringkas, terukur, dan
            tetap dalam kendali pelelang.
          </p>
        </div>

        {/* Sticky Underwater Depth Telemetry HUD */}
        <div className="sticky top-[4.4rem] z-20 mx-auto mb-8 max-w-3xl">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-ocean-200/25 bg-ocean-900/80 px-3.5 py-2.5 shadow-[0_14px_34px_-14px_rgba(2,16,36,0.85)] backdrop-blur-md sm:px-4">
            <div className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-teal-bright" />
              <span className="text-[11px] font-bold uppercase tracking-wider text-ocean-200/80">
                Kedalaman
              </span>
              <span
                ref={depthValueRef}
                className="font-display text-sm font-extrabold text-teal-bright tabular-nums"
              >
                {activePillar.depthLabel}
              </span>
              <span className="hidden text-xs font-semibold text-ocean-100/80 sm:inline">
                · {activePillar.zoneLabel}
              </span>
            </div>

            <div
              className="flex flex-wrap items-center gap-1.5"
              role="tablist"
              aria-label="Pilih pilar alur Avisa"
            >
              {LOOP_PILLARS.map((pillar, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={pillar.code}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => jumpToStation(idx)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-extrabold transition-colors ${
                      isActive
                        ? pillar.badgeClass
                        : "border-ocean-200/18 bg-ocean-800/55 text-ocean-200/80 hover:border-ocean-200/40 hover:text-white"
                    }`}
                  >
                    <span>{pillar.num}</span>
                    <span className="ml-1 hidden md:inline">{pillar.code}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* DESKTOP (lg+): Dedicated Center Submarine S-Curve Trench + Alternating Depth Stations */}
        <div ref={desktopStageRef} className="relative hidden lg:block">
          {/* Center Submarine Trench Overlay */}
          <div className="pointer-events-none absolute inset-y-0 left-1/2 z-10 w-[236px] -translate-x-1/2">
            <svg
              viewBox="0 0 236 1440"
              preserveAspectRatio="none"
              className="h-full w-full overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="avisaDiveWakeGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#16B8B3" />
                  <stop offset="35%" stopColor="#FBBF24" />
                  <stop offset="70%" stopColor="#57B956" />
                  <stop offset="100%" stopColor="#FB7185" />
                </linearGradient>
              </defs>

              {/* Ambient Depth Contour Guide */}
              <path
                id="avisa-dive-path"
                d={DESKTOP_S_PATH}
                fill="none"
                stroke="#8BC9E8"
                strokeOpacity="0.24"
                strokeWidth="2.8"
                strokeDasharray="7 11"
                strokeLinecap="round"
              />

              {/* Progressive DrawSVG Glowing Submarine Trail */}
              <path
                data-dive-wake
                d={DESKTOP_S_PATH}
                fill="none"
                stroke="url(#avisaDiveWakeGrad)"
                strokeWidth="3.6"
                strokeLinecap="round"
              />
            </svg>

            {/* 4 Distortion-Free Circular Waypoint Nodes */}
            {DESKTOP_NODES.map((node, idx) => {
              const pillar = LOOP_PILLARS[idx];
              if (!pillar) return null;
              const isReached = idx <= activeIndex;
              const isCurrent = idx === activeIndex;
              return (
                <button
                  key={pillar.code}
                  type="button"
                  onClick={() => jumpToStation(idx)}
                  aria-label={`Lompat ke pilar ${pillar.num} ${pillar.code}`}
                  style={{ left: `${node.leftPct}%`, top: `${node.topPct}%` }}
                  className="pointer-events-auto absolute z-10 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-bright"
                >
                  {isCurrent && (
                    <span
                      className="avisa-radar-ping absolute h-7 w-7 rounded-full border-2"
                      style={{ borderColor: pillar.accentHex }}
                      aria-hidden="true"
                    />
                  )}
                  <span
                    className="relative block rounded-full border-2 border-ocean-50 transition-transform duration-200 hover:scale-125"
                    style={{
                      width: isCurrent ? 16 : 12,
                      height: isCurrent ? 16 : 12,
                      backgroundColor: isReached ? pillar.accentHex : "#083E6E",
                    }}
                    aria-hidden="true"
                  />
                </button>
              );
            })}

            {/* Interactive GSAP MotionPath Submarine Rig (aspect ratio preserved!) */}
            <div data-sub-desktop className="pointer-events-auto absolute left-0 top-0 z-20">
              <div data-sub-tilt>
                <div data-sub-flip>
                  <SubmarineArtwork idSuffix="desktop" beamColor={activePillar.accentHex} />
                </div>
              </div>
            </div>
          </div>

          {/* 4 Alternating Depth Stations */}
          <div className="space-y-12 py-4">
            {LOOP_PILLARS.map((pillar, idx) => {
              const isLeft = idx % 2 === 0;
              return (
                <div
                  key={pillar.code}
                  className="grid grid-cols-[minmax(0,1fr)_236px_minmax(0,1fr)] items-center"
                >
                  {isLeft ? (
                    <>
                      <PillarStationCard
                        pillar={pillar}
                        index={idx}
                        isActive={activeIndex === idx}
                        onFocus={() => {
                          activeIndexRef.current = idx;
                          setActiveIndex(idx);
                        }}
                      />
                      <div aria-hidden="true" />
                      <div className="pl-6">
                        <p className="font-display text-5xl font-extrabold leading-none tracking-[-0.04em] text-ocean-100/12 tabular-nums">
                          {pillar.depthLabel}
                        </p>
                        <p className="mt-1 text-xs font-extrabold uppercase tracking-[0.2em] text-ocean-200/35">
                          {pillar.zoneLabel}
                        </p>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="pr-6 text-right">
                        <p className="font-display text-5xl font-extrabold leading-none tracking-[-0.04em] text-ocean-100/12 tabular-nums">
                          {pillar.depthLabel}
                        </p>
                        <p className="mt-1 text-xs font-extrabold uppercase tracking-[0.2em] text-ocean-200/35">
                          {pillar.zoneLabel}
                        </p>
                      </div>
                      <div aria-hidden="true" />
                      <PillarStationCard
                        pillar={pillar}
                        index={idx}
                        isActive={activeIndex === idx}
                        onFocus={() => {
                          activeIndexRef.current = idx;
                          setActiveIndex(idx);
                        }}
                      />
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* MOBILE / TABLET (< lg): Vertical Left Dive Rail + Compact Submarine */}
        <div ref={mobileStageRef} className="relative pl-12 sm:pl-16 lg:hidden">
          {/* Vertical Sonar Rail */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-6 left-4 top-6 w-0.5 rounded-full bg-ocean-200/20 sm:left-6"
          >
            <div
              data-mobile-wake
              className="h-full w-full rounded-full bg-gradient-to-b from-teal-bright via-amber-300 via-emerald-400 to-rose-400"
            />
          </div>

          {/* Compact Gliding Submarine */}
          <div
            data-sub-mobile
            className="pointer-events-auto absolute -left-3 top-2 z-20 sm:-left-1"
          >
            <SubmarineArtwork idSuffix="mobile" compact beamColor={activePillar.accentHex} />
          </div>

          <div className="space-y-5">
            {LOOP_PILLARS.map((pillar, idx) => (
              <PillarStationCard
                key={pillar.code}
                pillar={pillar}
                index={idx}
                isActive={activeIndex === idx}
                onFocus={() => {
                  activeIndexRef.current = idx;
                  setActiveIndex(idx);
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
