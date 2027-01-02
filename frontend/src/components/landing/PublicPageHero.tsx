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

      mm.add("(prefers-reduced-motion: reduce)", () => {
        gsap.set('[data-sub-boat="cruise"]', { x: 260 });
      });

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

        const parallaxBase = {
          trigger: heroRef.current,
          start: "top top",
          end: "bottom top",
          scrub: true,
        };
        gsap.to('[data-sub-parallax="clouds"]', {
          y: -26,
          ease: "none",
          scrollTrigger: parallaxBase,
        });
        gsap.to('[data-sub-parallax="ridges"]', {
          y: 22,
          ease: "none",
          scrollTrigger: parallaxBase,
        });

        // Subtle cruising boat gliding gently across the open bay on desktop
        const cruiseEl = heroRef.current?.querySelector('[data-sub-boat="cruise"]');
        const flipEl = heroRef.current?.querySelector('[data-sub-boat="flip"]');
        if (cruiseEl && flipEl && window.matchMedia("(min-width: 768px)").matches) {
          const tl = gsap.timeline({ repeat: -1 });
          tl.set(flipEl, { scaleX: 1, transformOrigin: "50% 100%" })
            .fromTo(cruiseEl, { x: 220 }, { x: 960, duration: 15, ease: "sine.inOut" })
            .to(cruiseEl, { duration: 1.6 })
            .to(flipEl, { scaleX: -1, duration: 0.45, ease: "power2.inOut" })
            .to(cruiseEl, { x: 220, duration: 15, ease: "sine.inOut" })
            .to(cruiseEl, { duration: 1.6 })
            .to(flipEl, { scaleX: 1, duration: 0.45, ease: "power2.inOut" });
          tl.time(4.2);
        }
      });
    },
    { scope: heroRef },
  );

  return (
    <section ref={heroRef} className="avisa-sky-hero relative overflow-hidden pt-16">
      {/* Drifting morning clouds & gliding coastal gulls */}
      <svg
        data-sub-parallax="clouds"
        className="pointer-events-none absolute inset-x-0 top-6 h-48 w-full opacity-85"
        viewBox="0 0 1440 200"
        fill="none"
        preserveAspectRatio="xMidYMin slice"
        aria-hidden="true"
      >
        <g className="avisa-cloud-drift">
          <path
            d="M84 84 C100 56 142 56 158 76 C178 62 216 72 222 96 L68 96 C65 87 72 82 84 84Z"
            fill="#FFFFFF"
            fillOpacity="0.84"
          />
          <path
            d="M520 42 C535 26 565 26 578 40 C594 32 620 40 624 56 L508 56 C507 48 512 42 520 42Z"
            fill="#FFFFFF"
            fillOpacity="0.62"
          />
          <path
            d="M1110 72 C1132 42 1184 42 1206 64 C1234 52 1274 62 1280 86 L1088 86 C1086 76 1096 70 1110 72Z"
            fill="#FFFFFF"
            fillOpacity="0.82"
          />
        </g>

        {/* Seagulls framing left & right sky */}
        <g className="avisa-gull-glide" opacity="0.7">
          <path
            d="M188 122 Q196 113 204 122 Q212 113 220 122"
            stroke="#0B4F8A"
            strokeWidth="2.2"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M242 140 Q248 133 254 140 Q260 133 266 140"
            stroke="#1674B8"
            strokeWidth="1.9"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M1196 116 Q1204 107 1212 116 Q1220 107 1228 116"
            stroke="#0B4F8A"
            strokeWidth="2.2"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M1268 136 Q1274 129 1280 136 Q1286 129 1292 136"
            stroke="#1674B8"
            strokeWidth="1.9"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      </svg>

      {/* Centered Sub-page Hero Copy (clean open sky above the rolling waves) */}
      <div className="relative z-10 mx-auto max-w-4xl px-4 pb-36 pt-10 text-center sm:px-6 sm:pb-40 sm:pt-14 lg:px-8">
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

      {/* Mobile (< md): Right-anchored cove with buoy, bobbing boat, mini lighthouse & animated 3-layer waves */}
      <svg
        className="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-[155px] w-full overflow-visible sm:h-[180px] md:hidden"
        viewBox="955 150 485 210"
        fill="none"
        preserveAspectRatio="xMaxYMax meet"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="subHeroIslandBackM" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#5AA9C9" />
            <stop offset="100%" stopColor="#287BA5" />
          </linearGradient>
          <linearGradient id="subHeroIslandMainM" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1D9490" />
            <stop offset="60%" stopColor="#0D6E73" />
            <stop offset="100%" stopColor="#084B57" />
          </linearGradient>
          <linearGradient id="subHeroBeaconBeamM" x1="1" y1="0.5" x2="0" y2="0.5">
            <stop offset="0%" stopColor="#FEF08A" stopOpacity="0.62" />
            <stop offset="100%" stopColor="#FEF08A" stopOpacity="0" />
          </linearGradient>
        </defs>

        <path
          d="M1110 296 Q1195 236 1295 224 Q1375 216 1470 250 L1470 310 L1110 310 Z"
          fill="url(#subHeroIslandBackM)"
          opacity="0.5"
        />
        <g>
          <g className="avisa-beacon">
            <polygon points="1282,190 980,152 980,236" fill="url(#subHeroBeaconBeamM)" />
          </g>
          <path
            d="M1165 304 Q1225 246 1320 236 Q1395 230 1460 258 L1460 320 L1165 320 Z"
            fill="url(#subHeroIslandMainM)"
          />
          <path
            d="M1165 298 Q1255 288 1350 294 Q1415 298 1460 292 L1460 320 L1165 320 Z"
            fill="#EFE5CE"
          />
          <path d="M1222 262 Q1234 226 1246 262 Z" fill="#0B5763" />
          <path d="M1344 252 Q1358 214 1372 252 Z" fill="#0E6D76" />
          <rect x="1256" y="252" width="56" height="14" rx="3" fill="#0B4F8A" />
          <polygon points="1266,252 1274,196 1294,196 1302,252" fill="#FFFFFF" />
          <polygon points="1269,234 1271.5,218 1296.5,218 1299,234" fill="#EA5D4A" />
          <rect x="1270" y="191" width="28" height="6" rx="1.5" fill="#062C56" />
          <rect
            x="1275"
            y="177"
            width="18"
            height="14"
            rx="1.5"
            fill="#FEF08A"
            stroke="#062C56"
            strokeWidth="2"
          />
          <path d="M1272 178 Q1284 162 1296 178 Z" fill="#0B4F8A" />
          <circle cx="1284" cy="160" r="3.5" fill="#EA5D4A" />
        </g>

        <g className="avisa-wave-drift">
          <path
            d="M600 302 C780 278 960 318 1140 296 C1320 276 1500 316 1680 296 L1680 375 L600 375 Z"
            fill="#2A8FD1"
            fillOpacity="0.78"
          />
          <path
            d="M600 302 C780 278 960 318 1140 296 C1320 276 1500 316 1680 296"
            stroke="#E2F3FC"
            strokeOpacity="0.55"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </g>
        <g transform="translate(1038, 278)">
          <g className="avisa-docked-bob-fast">
            <rect x="9" y="0" width="2.5" height="16" fill="#062C56" />
            <circle cx="10.25" cy="1" r="2.8" fill="#FEF08A" />
            <polygon points="4,22 8,10 12.5,10 16.5,22" fill="#EA5D4A" />
            <rect x="5.5" y="15" width="9.5" height="3.2" fill="#FFFFFF" />
            <path d="M0 22 L20.5 22 L17 29 L3.5 29 Z" fill="#062C56" />
          </g>
        </g>
        <g transform="translate(1118, 268)">
          <g className="avisa-docked-bob">
            <rect x="28" y="6" width="3" height="24" fill="#062C56" />
            <polygon points="31,8 44,13 31,18" fill="#EA5D4A" />
            <path d="M2 28 L66 28 L55 41 L12 41 Z" fill="#FFFFFF" />
            <path d="M5 32 L63 32 L59 36.5 L8 36.5 Z" fill="#0B4F8A" />
            <path d="M8 36.5 L59 36.5 L55 41 L12 41 Z" fill="#EA5D4A" />
          </g>
        </g>
        <g className="avisa-wave-reverse">
          <path
            d="M600 318 C780 338 960 296 1140 318 C1320 338 1500 298 1680 318 L1680 375 L600 375 Z"
            fill="#1674B8"
            fillOpacity="0.92"
          />
          <path
            d="M600 318 C780 338 960 296 1140 318 C1320 338 1500 298 1680 318"
            stroke="#FFFFFF"
            strokeOpacity="0.45"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </g>
        <g className="avisa-wave-front">
          <path
            d="M600 334 C780 318 960 348 1140 330 C1320 314 1500 348 1680 332 L1680 375 L600 375 Z"
            fill="#1063A6"
          />
          <path
            d="M600 334 C780 318 960 348 1140 330 C1320 314 1500 348 1680 332"
            stroke="#B9E2F5"
            strokeOpacity="0.52"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </g>
      </svg>

      {/* Desktop (md+): Full Coastal Bay Panorama (Left & Right Headlands, Beacon, Boats, Buoy & Animated Waves) */}
      <svg
        className="pointer-events-none absolute inset-x-0 bottom-0 z-0 hidden h-[210px] w-full overflow-visible md:block lg:h-[235px]"
        viewBox="0 150 1440 210"
        fill="none"
        preserveAspectRatio="xMidYMax slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="subHeroIslandBack" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#5AA9C9" />
            <stop offset="100%" stopColor="#287BA5" />
          </linearGradient>
          <linearGradient id="subHeroIslandMain" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1D9490" />
            <stop offset="60%" stopColor="#0D6E73" />
            <stop offset="100%" stopColor="#084B57" />
          </linearGradient>
          <linearGradient id="subHeroBeaconBeam" x1="1" y1="0.5" x2="0" y2="0.5">
            <stop offset="0%" stopColor="#FEF08A" stopOpacity="0.62" />
            <stop offset="100%" stopColor="#FEF08A" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Distant Left & Right Coastal Ridges */}
        <g data-sub-parallax="ridges" opacity="0.5">
          <path
            d="M-30 300 Q70 220 190 238 Q265 250 340 296 L-30 310 Z"
            fill="url(#subHeroIslandBack)"
          />
          <path
            d="M1110 296 Q1195 236 1295 224 Q1375 216 1470 250 L1470 310 L1110 310 Z"
            fill="url(#subHeroIslandBack)"
          />
        </g>

        {/* LEFT HEADLAND: Coastal Cove, Trees, Harbor Shed & Mini Pier */}
        <g>
          <path
            d="M-20 308 Q45 238 148 242 Q220 245 276 296 L276 320 L-20 320 Z"
            fill="url(#subHeroIslandMain)"
          />
          <path d="M-20 295 Q85 284 185 292 Q240 296 278 304 L278 320 L-20 320 Z" fill="#EFE5CE" />
          {/* Trees & TPI Mini Shed */}
          <path d="M52 254 Q64 218 76 254 Z" fill="#0B5763" />
          <path d="M76 260 Q90 214 104 260 Z" fill="#0E6D76" />
          <rect x="116" y="256" width="56" height="32" rx="2" fill="#E2F3FC" />
          <polygon points="108,258 144,234 180,258" fill="#0B4F8A" />
          <rect x="134" y="270" width="16" height="18" rx="1" fill="#062C56" />
          <rect x="155" y="265" width="10" height="9" rx="1" fill="#1674B8" />
          {/* Wooden Pier */}
          <rect x="206" y="286" width="9" height="34" fill="#062C56" />
          <rect x="246" y="286" width="9" height="34" fill="#062C56" />
          <rect x="196" y="281" width="76" height="9" rx="2" fill="#0B4F8A" />
          <rect x="196" y="279" width="76" height="3.5" rx="1.5" fill="#E2F3FC" opacity="0.88" />
        </g>

        {/* RIGHT HEADLAND: Coastal Hill & Harbor Signal Beacon */}
        <g>
          <g className="avisa-beacon">
            <polygon points="1282,190 980,152 980,236" fill="url(#subHeroBeaconBeam)" />
          </g>
          <path
            d="M1165 304 Q1225 246 1320 236 Q1395 230 1460 258 L1460 320 L1165 320 Z"
            fill="url(#subHeroIslandMain)"
          />
          <path
            d="M1165 298 Q1255 288 1350 294 Q1415 298 1460 292 L1460 320 L1165 320 Z"
            fill="#EFE5CE"
          />
          <path d="M1222 262 Q1234 226 1246 262 Z" fill="#0B5763" />
          <path d="M1344 252 Q1358 214 1372 252 Z" fill="#0E6D76" />
          <path d="M1372 258 Q1384 228 1396 258 Z" fill="#0B5763" />

          {/* Compact Coastal Beacon Tower (cousin of Home Lighthouse) */}
          <rect x="1256" y="252" width="56" height="14" rx="3" fill="#0B4F8A" />
          <polygon points="1266,252 1274,196 1294,196 1302,252" fill="#FFFFFF" />
          <polygon points="1269,234 1271.5,218 1296.5,218 1299,234" fill="#EA5D4A" />
          <rect x="1270" y="191" width="28" height="6" rx="1.5" fill="#062C56" />
          <rect
            x="1275"
            y="177"
            width="18"
            height="14"
            rx="1.5"
            fill="#FEF08A"
            stroke="#062C56"
            strokeWidth="2"
          />
          <path d="M1272 178 Q1284 162 1296 178 Z" fill="#0B4F8A" />
          <circle cx="1284" cy="160" r="3.5" fill="#EA5D4A" />
        </g>

        {/* BACK ANIMATED WAVE */}
        <g className="avisa-wave-drift">
          <path
            d="M-600 302 C-420 278 -240 318 -60 296 C120 276 300 316 480 296 C660 276 840 318 1020 296 C1200 276 1380 316 1560 296 C1740 278 1920 314 2100 298 L2100 375 L-600 375 Z"
            fill="#2A8FD1"
            fillOpacity="0.78"
          />
          <path
            d="M-600 302 C-420 278 -240 318 -60 296 C120 276 300 316 480 296 C660 276 840 318 1020 296 C1200 276 1380 316 1560 296 C1740 278 1920 314 2100 298"
            stroke="#E2F3FC"
            strokeOpacity="0.55"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </g>

        {/* Docked Fishing Boat (Left Cove — nested inner <g> for SVG transform safety) */}
        <g transform="translate(274, 260)">
          <g className="avisa-docked-bob-slow">
            <rect x="34" y="4" width="3" height="30" fill="#062C56" />
            <polygon points="37,6 52,12 37,18" fill="#16B8B3" />
            <rect x="18" y="20" width="22" height="14" rx="2" fill="#FFFFFF" />
            <rect x="22" y="23" width="7" height="5.5" rx="1" fill="#0B4F8A" />
            <path d="M2 34 L72 34 L61 48 L12 48 Z" fill="#0B4F8A" />
            <path d="M5 38 L68 38 L65 42.5 L8 42.5 Z" fill="#16B8B3" />
          </g>
        </g>

        {/* Cruising TPI Boat Across Open Bay (GSAP horizontal cruise on desktop) */}
        <g data-sub-boat="cruise" className="hidden md:block">
          <g transform="translate(0, 268)">
            <g className="avisa-docked-bob">
              <g data-sub-boat="flip">
                <path d="M-32 42 Q-14 38 2 41 Q-12 44 -28 46 Z" fill="#FFFFFF" opacity="0.62" />
                <rect x="36" y="2" width="3" height="32" fill="#062C56" />
                <polygon points="39,6 39,28 64,28" fill="#FFFFFF" opacity="0.94" />
                <polygon points="36,10 36,28 16,28" fill="#B9E2F5" opacity="0.9" />
                <polygon points="39,2 52,6 39,10" fill="#EA5D4A" />
                <rect x="18" y="22" width="22" height="12" rx="2" fill="#E2F3FC" />
                <path d="M2 32 L76 32 L84 27 L70 46 L10 46 Z" fill="#0B4F8A" />
                <path d="M5 36.5 L77 36.5 L73 41 L8 41 Z" fill="#16B8B3" />
              </g>
            </g>
          </g>
        </g>

        {/* Floating Maritime Channel Buoy (Right Mid-Bay) */}
        <g transform="translate(1098, 278)">
          <g className="avisa-docked-bob-fast">
            <rect x="9" y="0" width="2.5" height="16" fill="#062C56" />
            <circle cx="10.25" cy="1" r="2.8" fill="#FEF08A" />
            <polygon points="4,22 8,10 12.5,10 16.5,22" fill="#EA5D4A" />
            <rect x="5.5" y="15" width="9.5" height="3.2" fill="#FFFFFF" />
            <path d="M0 22 L20.5 22 L17 29 L3.5 29 Z" fill="#062C56" />
          </g>
        </g>

        {/* Docked Boat (Right Cove) */}
        <g transform="translate(1162, 268)">
          <g className="avisa-docked-bob">
            <rect x="28" y="6" width="3" height="24" fill="#062C56" />
            <polygon points="31,8 44,13 31,18" fill="#EA5D4A" />
            <path d="M2 28 L66 28 L55 41 L12 41 Z" fill="#FFFFFF" />
            <path d="M5 32 L63 32 L59 36.5 L8 36.5 Z" fill="#0B4F8A" />
            <path d="M8 36.5 L59 36.5 L55 41 L12 41 Z" fill="#EA5D4A" />
          </g>
        </g>

        {/* MID ANIMATED WAVE */}
        <g className="avisa-wave-reverse">
          <path
            d="M-600 318 C-420 338 -240 296 -60 318 C120 338 300 298 480 318 C660 338 840 296 1020 318 C1200 338 1380 298 1560 318 C1740 336 1920 300 2100 320 L2100 375 L-600 375 Z"
            fill="#1674B8"
            fillOpacity="0.92"
          />
          <path
            d="M-600 318 C-420 338 -240 296 -60 318 C120 338 300 298 480 318 C660 338 840 296 1020 318 C1200 338 1380 298 1560 318 C1740 336 1920 300 2100 320"
            stroke="#FFFFFF"
            strokeOpacity="0.45"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </g>

        {/* FRONT ANIMATED WAVE joining seamlessly into #1063a6 (.avisa-ocean-main) */}
        <g className="avisa-wave-front">
          <path
            d="M-600 334 C-420 318 -240 348 -60 330 C120 314 300 348 480 330 C660 314 840 348 1020 332 C1200 316 1380 346 1560 332 C1740 318 1920 346 2100 332 L2100 375 L-600 375 Z"
            fill="#1063A6"
          />
          <path
            d="M-600 334 C-420 318 -240 348 -60 330 C120 314 300 348 480 330 C660 314 840 348 1020 332 C1200 316 1380 346 1560 332 C1740 318 1920 346 2100 332"
            stroke="#B9E2F5"
            strokeOpacity="0.52"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </g>
      </svg>

      {/* Seamless 1px join into .avisa-ocean-main (#1063a6) */}
      <div aria-hidden="true" className="relative z-10 -mt-px h-2 w-full bg-[#1063a6]" />
    </section>
  );
}
