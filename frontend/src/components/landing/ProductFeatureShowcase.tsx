import {
  CheckCircle2,
  Lock,
  Mic,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { gsap, useGSAP } from "../../lib/gsap";
import { FeatureVideoFallback } from "./FeatureVideoFallback";
import { PRODUCT_FEATURES, type ProductFeatureId, type ProductFeatureItem } from "./landingData";

const FEATURE_ICONS: Record<ProductFeatureId, typeof Mic> = {
  intake: Mic,
  alokasi: SlidersHorizontal,
  nego: ShieldCheck,
  deal: Lock,
  adapt: RefreshCw,
};

export function ProductFeatureShowcase() {
  const [activeId, setActiveId] = useState<ProductFeatureId>("intake");
  const [isPaused, setIsPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [failedVideos, setFailedVideos] = useState<Record<string, boolean>>({});

  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const activeFeature: ProductFeatureItem =
    PRODUCT_FEATURES.find((item) => item.id === activeId) ?? PRODUCT_FEATURES[0]!;
  const videoUnavailable = Boolean(failedVideos[activeFeature.id]);

  const advanceToNextFeature = useCallback(() => {
    setActiveId((current) => {
      const idx = PRODUCT_FEATURES.findIndex((item) => item.id === current);
      const next = PRODUCT_FEATURES[(idx + 1) % PRODUCT_FEATURES.length];
      return next ? next.id : PRODUCT_FEATURES[0]!.id;
    });
  }, []);

  // Smooth GSAP transition when switching feature items
  useGSAP(
    () => {
      if (!stageRef.current) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      gsap.fromTo(
        stageRef.current,
        { y: 12, opacity: 0.35 },
        {
          y: 0,
          opacity: 1,
          duration: 0.38,
          ease: "power2.out",
          clearProps: "transform,opacity",
        },
      );
    },
    { scope: sectionRef, dependencies: [activeId] },
  );

  // Sync play/pause & reset progress when switching features
  useEffect(() => {
    setProgress(0);
    setIsPaused(false);
    const el = videoRef.current;
    if (!el || videoUnavailable) return;

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.currentTime = 0;
    if (prefersReduced) {
      el.pause();
      setIsPaused(true);
      return;
    }

    void el.play().catch(() => {
      setIsPaused(true);
    });
  }, [activeId, videoUnavailable]);

  // Auto-advance fallback timer if video fails to load (respects reduced motion & pause)
  useEffect(() => {
    if (!videoUnavailable || isPaused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const durationMs = 6000;
    const startedAt = performance.now();
    const timer = window.setInterval(() => {
      const pct = Math.min(100, ((performance.now() - startedAt) / durationMs) * 100);
      setProgress(pct);
      if (pct >= 100) {
        window.clearInterval(timer);
        advanceToNextFeature();
      }
    }, 60);

    return () => window.clearInterval(timer);
  }, [activeId, videoUnavailable, isPaused, advanceToNextFeature]);

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el || videoUnavailable) return;
    if (el.paused) {
      void el.play();
      setIsPaused(false);
    } else {
      el.pause();
      setIsPaused(true);
    }
  };

  const handleReplay = () => {
    const el = videoRef.current;
    if (!el || videoUnavailable) return;
    el.currentTime = 0;
    void el.play();
    setIsPaused(false);
  };

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el || !el.duration || Number.isNaN(el.duration)) return;
    setProgress(Math.min(100, (el.currentTime / el.duration) * 100));
  };

  return (
    <section ref={sectionRef} id="fitur" className="relative z-10 pb-10 pt-14 sm:pb-14 sm:pt-18">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div data-anim="section-heading" className="mb-10 text-center">
          <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
            Fitur Utama Avisa di Dermaga
          </h2>
          <p className="mx-auto mt-2.5 max-w-2xl text-sm leading-relaxed text-ocean-100/90">
            Pilih salah satu fitur di samping untuk melihat pratinjau singkat cara kerja Avisa dari
            pencatatan tangkapan hingga laporan tutup hari.
          </p>
        </div>

        {/* Mobile Quick Feature Pill Selector (keeps video right below the tabs on phones) */}
        <div
          className="mb-5 flex flex-wrap justify-center gap-2 lg:hidden"
          role="tablist"
          aria-label="Pilih fitur utama Avisa"
        >
          {PRODUCT_FEATURES.map((item) => {
            const isActive = item.id === activeId;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveId(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-extrabold transition-colors ${
                  isActive
                    ? item.badgeClass
                    : "border-ocean-200/20 bg-ocean-900/65 text-ocean-100/85 hover:border-ocean-200/45 hover:text-white"
                }`}
              >
                <span className="tabular-nums">{item.num}</span>
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
          {/* LEFT: Clickable Feature List (Desktop primary navigation, also accessible below video on mobile) */}
          <div
            role="tablist"
            aria-label="Daftar fitur utama Avisa"
            className="order-2 space-y-2.5 lg:order-1 lg:col-span-5"
          >
            {PRODUCT_FEATURES.map((item) => {
              const Icon = FEATURE_ICONS[item.id];
              const isActive = item.id === activeId;

              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveId(item.id)}
                  className={`group relative w-full cursor-pointer overflow-hidden rounded-2xl border p-4 text-left transition-colors sm:p-5 ${
                    isActive
                      ? "border-teal-bright/65 bg-gradient-to-br from-[#0e4d86]/88 via-[#083868]/92 to-[#052347]/95 shadow-[0_16px_38px_-14px_rgba(2,16,36,0.78)]"
                      : "border-ocean-200/18 bg-ocean-900/50 hover:border-ocean-200/40 hover:bg-ocean-900/75"
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <span
                      className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                        isActive
                          ? item.badgeClass
                          : "border-ocean-200/20 bg-ocean-800/75 text-ocean-200 group-hover:text-white"
                      }`}
                    >
                      <Icon className="h-4 w-4" strokeWidth={2} />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[11px] font-extrabold uppercase tracking-wider tabular-nums ${
                            isActive ? item.accentClass : "text-ocean-200/70"
                          }`}
                        >
                          {item.num}
                        </span>
                        <h3 className="text-sm font-extrabold leading-snug text-white sm:text-base">
                          {item.title}
                        </h3>
                      </div>
                      <p
                        className={`mt-1 text-xs leading-relaxed ${
                          isActive ? "text-ocean-50/95" : "text-ocean-100/75"
                        }`}
                      >
                        {item.summary}
                      </p>
                    </div>
                  </div>

                  {/* Active bottom progress hairline */}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-ocean-800/80"
                    >
                      <span
                        className="block h-full bg-gradient-to-r from-lagoon-teal to-teal-bright transition-[width] duration-150 ease-linear"
                        style={{ width: `${progress}%` }}
                      />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* RIGHT: Sticky Short Feature Video Frame */}
          <div className="order-1 lg:sticky lg:top-24 lg:order-2 lg:col-span-7">
            <div
              ref={stageRef}
              className="overflow-hidden rounded-3xl border border-ocean-200/25 bg-gradient-to-b from-[#0b4b84]/85 via-[#073461]/92 to-[#041d3d]/96 shadow-[0_26px_60px_-18px_rgba(2,16,36,0.85)] backdrop-blur-md"
            >
              {/* Top App Window Chrome + Playback Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ocean-200/15 bg-ocean-900/70 px-4 py-3 sm:px-5">
                <div className="flex items-center gap-2.5">
                  <span className="flex items-center gap-1.5" aria-hidden="true">
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-300/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums ${activeFeature.badgeClass}`}
                  >
                    {activeFeature.num} · {activeFeature.moduleLabel}
                  </span>
                </div>

                {!videoUnavailable && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label={isPaused ? "Putar pratinjau video" : "Jeda pratinjau video"}
                      className="inline-flex items-center gap-1 rounded-full border border-ocean-200/25 bg-ocean-800/80 px-2.5 py-1 text-[11px] font-bold text-ocean-50 transition-colors hover:border-teal-bright hover:text-white"
                    >
                      {isPaused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                      <span>{isPaused ? "Putar" : "Jeda"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleReplay}
                      aria-label="Putar ulang video fitur"
                      title="Putar ulang"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-ocean-200/25 bg-ocean-800/80 text-ocean-100 transition-colors hover:border-teal-bright hover:text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* 16:9 Short Video Stage (with seamless GSAP UI Fallback) */}
              <div className="relative aspect-video w-full overflow-hidden bg-[#041a36]">
                {videoUnavailable ? (
                  <FeatureVideoFallback feature={activeFeature} />
                ) : (
                  <>
                    <video
                      key={activeFeature.id}
                      ref={videoRef}
                      poster={activeFeature.posterSrc}
                      muted
                      playsInline
                      preload="metadata"
                      onTimeUpdate={handleTimeUpdate}
                      onEnded={advanceToNextFeature}
                      onError={() =>
                        setFailedVideos((prev) => ({ ...prev, [activeFeature.id]: true }))
                      }
                      className="h-full w-full object-cover object-top"
                    >
                      <source src={activeFeature.videoWebmSrc} type="video/webm" />
                      <source src={activeFeature.videoMp4Src} type="video/mp4" />
                    </video>
                    {/* Video timeline bar */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-ocean-900/75"
                    >
                      <div
                        className="h-full bg-gradient-to-r from-lagoon-teal to-teal-bright transition-[width] duration-150 ease-linear"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Active Feature Highlights Footer */}
              <div className="border-t border-ocean-200/15 bg-ocean-900/65 px-4 py-4 sm:px-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-base font-extrabold text-white sm:text-lg">
                    {activeFeature.title}
                  </h3>
                  <span className="text-[11px] font-semibold text-ocean-200/75">
                    Pratinjau langsung antarmuka Avisa
                  </span>
                </div>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {activeFeature.highlights.map((hl) => (
                    <li
                      key={hl}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-ocean-200/18 bg-ocean-800/65 px-3 py-1.5 text-[11px] font-semibold text-ocean-50/95"
                    >
                      <CheckCircle2
                        className={`h-3.5 w-3.5 shrink-0 ${activeFeature.accentClass}`}
                      />
                      <span>{hl}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
