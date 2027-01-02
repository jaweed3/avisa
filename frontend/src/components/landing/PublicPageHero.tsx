import { useRef } from "react";
import { gsap, useGSAP } from "../../lib/gsap";
import type { ProductAnchorLink } from "./landingData";

interface PublicPageHeroProps {
  title: string;
  subtitle: string;
  anchors?: readonly ProductAnchorLink[];
}

export function PublicPageHero({ title, subtitle, anchors }: PublicPageHeroProps) {
  const heroRef = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.fromTo(
          "[data-subhero-intro]",
          { y: 18, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.6,
            stagger: 0.08,
            ease: "power3.out",
            clearProps: "transform,opacity",
          },
        );
      });
    },
    { scope: heroRef },
  );

  return (
    <section ref={heroRef} className="avisa-sky-hero relative overflow-hidden pt-16">
      <svg
        className="pointer-events-none absolute inset-x-0 top-6 h-40 w-full opacity-75"
        viewBox="0 0 1200 180"
        fill="none"
        preserveAspectRatio="xMidYMin slice"
        aria-hidden="true"
      >
        <g className="avisa-cloud-drift">
          <path
            d="M80 80 C95 54 135 54 150 74 C170 60 206 70 212 94 L64 94 C61 85 68 80 80 80Z"
            fill="#FFFFFF"
            fillOpacity="0.82"
          />
          <path
            d="M860 66 C880 38 928 38 948 60 C974 48 1012 58 1018 82 L840 82 C838 72 848 66 860 66Z"
            fill="#FFFFFF"
            fillOpacity="0.76"
          />
          <path
            d="M520 44 C535 28 565 28 578 42 C594 34 620 42 624 58 L508 58 C507 50 512 44 520 44Z"
            fill="#FFFFFF"
            fillOpacity="0.62"
          />
        </g>
      </svg>

      <div className="relative z-10 mx-auto max-w-5xl px-4 pb-16 pt-10 text-center sm:px-6 sm:pb-20 sm:pt-14 lg:px-8">
        <h1
          data-subhero-intro
          className="text-3xl font-extrabold leading-[1.08] tracking-[-0.028em] text-ocean-800 sm:text-5xl"
        >
          {title}
        </h1>
        <p
          data-subhero-intro
          className="mx-auto mt-3.5 max-w-2xl text-sm font-medium leading-relaxed text-ocean-700 sm:text-base"
        >
          {subtitle}
        </p>

        {anchors && anchors.length > 0 && (
          <nav
            data-subhero-intro
            aria-label="Loncat ke bagian halaman"
            className="mt-6 flex flex-wrap items-center justify-center gap-2"
          >
            {anchors.map((anchor) => (
              <a
                key={anchor.id}
                href={`#${anchor.id}`}
                className="rounded-full border border-lagoon-teal/35 bg-white/85 px-3.5 py-1.5 text-xs font-bold text-ocean-700 shadow-xs transition-colors hover:border-ocean-600 hover:bg-ocean-600 hover:text-white"
              >
                {anchor.label}
              </a>
            ))}
          </nav>
        )}
      </div>

      {/* Layered ocean horizon wave joining seamlessly into #1063a6 (.avisa-ocean-main) */}
      <svg
        className="pointer-events-none block h-14 w-full sm:h-20"
        viewBox="0 0 1440 96"
        fill="none"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M0 44 C180 18 360 66 540 42 C720 18 900 64 1080 40 C1260 16 1360 36 1440 30 L1440 96 L0 96 Z"
          fill="#55A6D6"
          fillOpacity="0.42"
        />
        <path
          d="M0 58 C240 30 480 76 720 52 C960 28 1200 72 1440 46 L1440 96 L0 96 Z"
          fill="#1674B8"
          fillOpacity="0.72"
        />
        <path
          d="M0 68 C220 48 440 84 660 66 C880 48 1140 82 1440 58 L1440 96 L0 96 Z"
          fill="#1063a6"
        />
      </svg>
    </section>
  );
}
