import { ArrowDown, ArrowRight } from "lucide-react";
import { useRef } from "react";
import { Link } from "react-router";
import { gsap, useGSAP } from "../../lib/gsap";
import { HeroHarborArtwork, HeroMetricsStrip } from "./HeroHarborScene";

interface HeroSectionProps {
  isAuthenticated: boolean;
  primaryCtaTo: string;
  primaryCtaLabel: string;
}

export function HeroSection({ isAuthenticated, primaryCtaTo, primaryCtaLabel }: HeroSectionProps) {
  const heroRef = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: reduce)", () => {
        gsap.set('[data-boat="patrol"]', { x: 640 });
        gsap.set('[data-boat="flip"]', { scaleX: 1 });
      });

      mm.add("(prefers-reduced-motion: no-preference)", () => {
        // Entrance stagger for hero copy and bottom strip cards (explicit fromTo safe under StrictMode)
        gsap.fromTo(
          "[data-hero-intro]",
          { y: 22, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.72,
            stagger: 0.09,
            ease: "power3.out",
            clearProps: "transform,opacity",
          },
        );
        gsap.fromTo(
          "[data-hero-metric]",
          { y: 18, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.6,
            delay: 0.25,
            stagger: 0.08,
            ease: "power2.out",
            clearProps: "transform,opacity",
          },
        );

        // Scroll-scrubbed maritime parallax across sky, islands, and copy
        const parallaxBase = {
          trigger: heroRef.current,
          start: "top top",
          end: "bottom top",
          scrub: true,
        };
        gsap.to('[data-parallax="clouds"]', { y: -45, ease: "none", scrollTrigger: parallaxBase });
        gsap.to('[data-parallax="island-back"]', {
          y: 42,
          ease: "none",
          scrollTrigger: parallaxBase,
        });
        gsap.to('[data-parallax="island-main"]', {
          y: 22,
          ease: "none",
          scrollTrigger: parallaxBase,
        });
        gsap.to("[data-hero-copy]", {
          y: -52,
          opacity: 0.22,
          ease: "none",
          scrollTrigger: parallaxBase,
        });

        // Run harbor patrol boat timeline only on desktop (md+), where full pier + boats SVG is visible
        const harborSvg = heroRef.current?.querySelector<SVGSVGElement>("svg[data-harbor-svg]");
        const boatPatrol = heroRef.current?.querySelector('[data-boat="patrol"]');
        const boatFlip = heroRef.current?.querySelector('[data-boat="flip"]');
        const boatBob = heroRef.current?.querySelector('[data-boat="bob"]');

        const dockX = 685;
        let boatTl: gsap.core.Timeline | null = null;
        let resizeTimer = 0;

        const getOffscreenLeftX = () => {
          const ctm = harborSvg?.getScreenCTM();
          if (!ctm || ctm.a === 0) return -260;
          const visibleLeftSvgX = -ctm.e / ctm.a;
          return Math.min(-240, visibleLeftSvgX - 240);
        };

        const buildBoatTimeline = (seekRatio: number) => {
          if (!boatPatrol || !boatFlip || !window.matchMedia("(min-width: 768px)").matches) return;
          boatTl?.kill();
          const startX = getOffscreenLeftX();
          const travelDuration = Math.max(7.5, Math.min(13, (dockX - startX) / 108));

          const tl = gsap.timeline({ repeat: -1 });
          tl.set(boatFlip, { scaleX: 1, transformOrigin: "50% 100%" })
            .fromTo(
              boatPatrol,
              { x: startX },
              { x: dockX, duration: travelDuration, ease: "power1.out" },
            )
            .to(boatPatrol, { duration: 4.2 })
            .to(boatFlip, { scaleX: -1, duration: 0.45, ease: "power2.inOut" })
            .to(boatPatrol, { x: startX, duration: travelDuration + 0.4, ease: "power1.in" })
            .set(boatFlip, { scaleX: 1 })
            .to(boatPatrol, { duration: 1.0 });
          tl.time(travelDuration * seekRatio);
          boatTl = tl;
        };

        if (boatPatrol && boatFlip) {
          buildBoatTimeline(0.72);
          const onResize = () => {
            window.clearTimeout(resizeTimer);
            resizeTimer = window.setTimeout(() => buildBoatTimeline(0.72), 200);
          };
          window.addEventListener("resize", onResize);

          if (boatBob) {
            gsap.to(boatBob, {
              y: -5,
              rotation: 1.2,
              transformOrigin: "50% 100%",
              duration: 2.0,
              ease: "sine.inOut",
              repeat: -1,
              yoyo: true,
            });
          }

          return () => {
            window.clearTimeout(resizeTimer);
            window.removeEventListener("resize", onResize);
            boatTl?.kill();
          };
        }
      });
    },
    { scope: heroRef },
  );

  return (
    <section
      ref={heroRef}
      id="hero"
      className="avisa-sky-hero relative flex min-h-[100svh] flex-col justify-between overflow-hidden pt-16"
    >
      {/* Sky & Harbor stage */}
      <div className="relative flex flex-1 items-center overflow-hidden">
        {/* Drifting morning clouds */}
        <svg
          data-parallax="clouds"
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

        {/* Big coastal island, lighthouse, docked boats & GSAP patrol boat */}
        <HeroHarborArtwork />

        {/* Hero Copy left-aligned above waterline */}
        <div
          data-hero-copy
          className="relative z-10 mx-auto w-full max-w-7xl px-4 pb-80 pt-10 sm:px-6 sm:pb-80 lg:px-8 lg:pb-36 lg:pt-6"
        >
          <div className="max-w-xl xl:max-w-2xl">
            <div
              data-hero-intro
              className="mb-4 inline-flex items-center gap-2 rounded-full border border-ocean-200 bg-white/85 px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-ocean-600 shadow-sm"
            >
              <span className="h-2 w-2 animate-pulse rounded-full bg-lagoon-teal" />
              AI Agent Alokasi TPI · Human-in-the-Loop
            </div>
            <h1
              data-hero-intro
              className="text-3xl font-black leading-[1.05] tracking-tight text-ocean-800 sm:text-5xl lg:text-[3.25rem]"
            >
              Jangan Biarkan Tangkapan Pagi Turun Mutu Karena Koordinasi Lambat.
            </h1>
            <p
              data-hero-intro
              className="mt-4 max-w-lg text-sm font-medium leading-relaxed text-ocean-700 sm:text-base"
            >
              Pelelang di TPI cukup input batch sekali lewat ketik atau suara—dengan konfirmasi baca
              ulang sebelum jalan. <strong>Avisa</strong> menyusun alokasi sesuai kesegaran dan
              kapasitas mitra, menunggu <strong>Approval Gate</strong> pelelang, lalu menangani
              penawaran, nego, kunci deal, sampai redistribusi saat mitra diam.
            </p>
            <div data-hero-intro className="mt-6 flex flex-wrap items-center gap-3">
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
