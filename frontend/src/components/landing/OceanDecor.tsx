import { useState, type CSSProperties } from "react";
import { WaterTransitionLink } from "../ui/WaterTransitionLink";
import { PUBLIC_NAV_LINKS } from "./landingData";

interface BubbleSpec {
  left: string;
  size: string;
  dur: string;
  delay: string;
  sway: string;
  alpha: string;
}

interface FishSpec {
  id: string;
  top: string;
  width: number;
  height: number;
  dir: "right" | "left";
  speedClass: "avisa-fish-right" | "avisa-fish-right-slow" | "avisa-fish-left";
  delay: string;
  opacity: number;
  bodyFill: string;
  finFill: string;
  label: string;
}

const BUBBLE_COUNT = 64;

// Generator deterministik agar 64 gelembung tersebar merata dari dasar sampai puncak <main>
const BUBBLES: readonly BubbleSpec[] = Array.from({ length: BUBBLE_COUNT }, (_, i) => {
  const isLeftEdge = i % 8 === 0;
  const isRightEdge = i % 8 === 4;
  const leftPct = isLeftEdge
    ? 0.8 + ((i * 1.3) % 4.2)
    : isRightEdge
      ? 95 + ((i * 1.1) % 4)
      : 4 + ((i * 37.3) % 92);

  const sizePx = 8 + ((i * 7) % 21); // 8px..28px
  const durSec = 14 + ((i * 5) % 15); // 14s..28s
  const progress = (i + 0.35) / BUBBLE_COUNT;
  const delaySec = -(progress * durSec);
  const swayPx = (i % 2 === 0 ? 1 : -1) * (10 + ((i * 3) % 16));
  const alpha = sizePx >= 20 ? 0.44 : sizePx >= 14 ? 0.58 : 0.72;

  return {
    left: `${leftPct.toFixed(1)}%`,
    size: `${sizePx}px`,
    dur: `${durSec}s`,
    delay: `${delaySec.toFixed(2)}s`,
    sway: `${swayPx}px`,
    alpha: alpha.toFixed(2),
  };
});

const OCEAN_FISH: readonly FishSpec[] = [
  {
    id: "fish-top-right",
    top: "6%",
    width: 82,
    height: 34,
    dir: "right",
    speedClass: "avisa-fish-right",
    delay: "-4s",
    opacity: 0.42,
    bodyFill: "#55A6D6",
    finFill: "#16B8B3",
    label: "Ikan pelagis 1",
  },
  {
    id: "fish-upper-left",
    top: "18%",
    width: 68,
    height: 29,
    dir: "left",
    speedClass: "avisa-fish-left",
    delay: "-9s",
    opacity: 0.36,
    bodyFill: "#8BC9E8",
    finFill: "#0D9B9E",
    label: "Ikan pelagis 2",
  },
  {
    id: "fish-mid-right",
    top: "36%",
    width: 92,
    height: 38,
    dir: "right",
    speedClass: "avisa-fish-right-slow",
    delay: "-15s",
    opacity: 0.38,
    bodyFill: "#16B8B3",
    finFill: "#8BC9E8",
    label: "Ikan pelagis 3",
  },
  {
    id: "fish-mid-left",
    top: "54%",
    width: 60,
    height: 26,
    dir: "left",
    speedClass: "avisa-fish-left",
    delay: "-2s",
    opacity: 0.34,
    bodyFill: "#55A6D6",
    finFill: "#B9E2F5",
    label: "Ikan pelagis 4",
  },
  {
    id: "fish-lower-right",
    top: "71%",
    width: 78,
    height: 33,
    dir: "right",
    speedClass: "avisa-fish-right",
    delay: "-11s",
    opacity: 0.4,
    bodyFill: "#16B8B3",
    finFill: "#55A6D6",
    label: "Ikan pelagis 5",
  },
  {
    id: "fish-seabed-left",
    top: "85%",
    width: 88,
    height: 36,
    dir: "left",
    speedClass: "avisa-fish-left",
    delay: "-18s",
    opacity: 0.48,
    bodyFill: "#8BC9E8",
    finFill: "#16B8B3",
    label: "Ikan dasar laut 1",
  },
  {
    id: "fish-seabed-right",
    top: "92%",
    width: 62,
    height: 26,
    dir: "right",
    speedClass: "avisa-fish-right-slow",
    delay: "-6s",
    opacity: 0.46,
    bodyFill: "#55A6D6",
    finFill: "#E2F3FC",
    label: "Ikan dasar laut 2",
  },
];

const BURST_OFFSETS = [
  { bx: "-16px", by: "-44px", size: 8 },
  { bx: "8px", by: "-58px", size: 11 },
  { bx: "24px", by: "-38px", size: 7 },
  { bx: "-4px", by: "-30px", size: 9 },
] as const;

function FishGlyph({
  width,
  height,
  dir,
  bodyFill,
  finFill,
}: Pick<FishSpec, "width" | "height" | "dir" | "bodyFill" | "finFill">) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 86 36"
      fill="none"
      style={dir === "left" ? { transform: "scaleX(-1)" } : undefined}
    >
      <path d="M18 18 C30 4 56 4 74 18 C56 32 30 32 18 18 Z" fill={bodyFill} />
      <path d="M22 18 L4 8 L8 18 L4 28 Z" fill={finFill} />
      <path d="M48 6 L42 1 L44 9 Z" fill={bodyFill} />
      <path d="M46 29 L41 34 L43 26 Z" fill={finFill} fillOpacity="0.85" />
      <circle cx="62" cy="15" r="2.2" fill="#041A36" />
    </svg>
  );
}

function InteractiveFish({ fish }: { fish: FishSpec }) {
  const [burstKey, setBurstKey] = useState(0);

  const handleInteract = () => {
    setBurstKey((prev) => prev + 1);
  };

  return (
    <div
      className={`${fish.speedClass} pointer-events-none absolute left-0`}
      style={{ top: fish.top, animationDelay: fish.delay, opacity: fish.opacity }}
    >
      <button
        type="button"
        onClick={handleInteract}
        aria-label={fish.label}
        className="pointer-events-auto relative block cursor-pointer rounded-full bg-transparent p-1 transition-transform duration-200 hover:scale-125 focus:outline-none"
      >
        <span
          key={burstKey}
          className={
            burstKey > 0
              ? fish.dir === "right"
                ? "block avisa-fish-dart"
                : "block avisa-fish-dart-left"
              : "block"
          }
        >
          <FishGlyph
            width={fish.width}
            height={fish.height}
            dir={fish.dir}
            bodyFill={fish.bodyFill}
            finFill={fish.finFill}
          />
        </span>

        {burstKey > 0 &&
          BURST_OFFSETS.map((item, idx) => (
            <span
              key={`${burstKey}-${idx}`}
              className="avisa-burst-bubble pointer-events-none absolute left-1/2 top-1/2 rounded-full border border-ocean-50/80 bg-ocean-100/50"
              style={
                {
                  width: item.size,
                  height: item.size,
                  "--bx": item.bx,
                  "--by": item.by,
                } as CSSProperties
              }
            />
          ))}
      </button>
    </div>
  );
}

function SeabedKelpAndReef() {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-80 overflow-hidden sm:h-96">
      {/* Subtle dark reef / sandy seabed ridges */}
      <svg
        className="absolute inset-x-0 bottom-0 h-32 w-full sm:h-40"
        viewBox="0 0 1440 160"
        fill="none"
        preserveAspectRatio="none"
      >
        <path
          d="M0 108 C180 74 360 124 560 96 C780 64 980 122 1200 88 C1320 70 1390 88 1440 96 L1440 160 L0 160 Z"
          fill="#062B52"
          fillOpacity="0.6"
        />
        <path
          d="M0 126 C220 98 440 142 700 116 C960 90 1200 136 1440 108 L1440 160 L0 160 Z"
          fill="#031932"
          fillOpacity="0.88"
        />
      </svg>

      {/* Left kelp cluster */}
      <svg
        className="absolute bottom-0 left-0 h-72 w-60 sm:h-80 sm:w-72"
        viewBox="0 0 240 280"
        fill="none"
      >
        <path
          className="avisa-kelp-sway"
          d="M36 280 C20 226 56 194 38 146 C22 102 54 68 34 22 C54 62 68 100 54 146 C40 186 70 228 58 280 Z"
          fill="#0D9B9E"
          fillOpacity="0.52"
        />
        <path
          className="avisa-kelp-sway-alt"
          d="M84 280 C72 232 104 202 88 156 C74 114 106 88 92 44 C110 84 118 120 102 160 C90 198 116 234 104 280 Z"
          fill="#16B8B3"
          fillOpacity="0.38"
        />
        <path
          className="avisa-kelp-sway"
          d="M134 280 C126 244 146 222 136 194 C130 170 148 150 140 126 C156 150 158 176 148 200 C142 226 160 248 152 280 Z"
          fill="#0B5F74"
          fillOpacity="0.62"
        />
        <path
          className="avisa-kelp-sway-alt"
          d="M180 280 C174 256 188 242 182 220 C178 206 190 192 186 176 C196 194 198 210 192 226 C188 244 200 258 194 280 Z"
          fill="#0D9B9E"
          fillOpacity="0.36"
        />
      </svg>

      {/* Subtle center seaweed tufts (visible between closing CTA and footer) */}
      <svg
        className="absolute bottom-0 left-[30%] hidden h-40 w-44 md:block"
        viewBox="0 0 180 160"
        fill="none"
      >
        <path
          className="avisa-kelp-sway-alt"
          d="M52 160 C42 132 62 114 52 88 C44 66 60 50 52 28 C64 50 70 70 62 92 C54 114 74 134 66 160 Z"
          fill="#0D9B9E"
          fillOpacity="0.32"
        />
        <path
          className="avisa-kelp-sway"
          d="M98 160 C92 138 106 124 98 104 C92 88 106 76 100 58 C110 76 114 92 108 108 C102 126 116 142 110 160 Z"
          fill="#16B8B3"
          fillOpacity="0.24"
        />
      </svg>

      {/* Right kelp cluster */}
      <svg
        className="absolute bottom-0 right-0 h-72 w-60 sm:h-80 sm:w-72"
        viewBox="0 0 240 280"
        fill="none"
      >
        <path
          className="avisa-kelp-sway-alt"
          d="M198 280 C214 226 178 194 196 146 C212 102 180 68 200 22 C180 62 166 100 180 146 C194 186 164 228 176 280 Z"
          fill="#0D9B9E"
          fillOpacity="0.52"
        />
        <path
          className="avisa-kelp-sway"
          d="M150 280 C162 232 130 202 146 156 C160 114 128 88 142 44 C124 84 116 120 132 160 C144 198 118 234 130 280 Z"
          fill="#16B8B3"
          fillOpacity="0.38"
        />
        <path
          className="avisa-kelp-sway-alt"
          d="M100 280 C108 244 88 222 98 194 C104 170 86 150 94 126 C78 150 76 176 86 200 C92 226 74 248 82 280 Z"
          fill="#0B5F74"
          fillOpacity="0.62"
        />
        <path
          className="avisa-kelp-sway"
          d="M54 280 C60 256 46 242 52 220 C56 206 44 192 48 176 C38 194 36 210 42 226 C46 244 34 258 40 280 Z"
          fill="#16B8B3"
          fillOpacity="0.32"
        />
      </svg>
    </div>
  );
}

export function SeabedHorizonEdge() {
  return (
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
  );
}

interface OceanBubblesProps {
  compact?: boolean;
}

export function OceanBubbles({ compact = false }: OceanBubblesProps) {
  const activeBubbles = compact ? BUBBLES.slice(0, 26) : BUBBLES;
  const activeFish = compact ? OCEAN_FISH.slice(0, 3) : OCEAN_FISH;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {/* Subtle sunlit diagonal water rays entering from top surface */}
      <svg
        className="absolute inset-x-0 top-0 h-[480px] w-full opacity-20"
        viewBox="0 0 1440 480"
        fill="none"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="landingOceanRay" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#B9E2F5" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#B9E2F5" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon points="160,0 310,0 520,480 250,480" fill="url(#landingOceanRay)" />
        <polygon points="560,0 710,0 940,480 680,480" fill="url(#landingOceanRay)" opacity="0.72" />
        <polygon
          points="1000,0 1180,0 1350,480 1070,480"
          fill="url(#landingOceanRay)"
          opacity="0.54"
        />
      </svg>

      {/* Rising bubbles across full height */}
      {activeBubbles.map((bubble, idx) => (
        <span
          key={idx}
          className="avisa-bubble"
          style={
            {
              left: bubble.left,
              width: bubble.size,
              height: bubble.size,
              "--dur": bubble.dur,
              "--delay": bubble.delay,
              "--sway": bubble.sway,
              "--alpha": bubble.alpha,
            } as CSSProperties
          }
        />
      ))}

      {/* Interactive swimming pelagic fish across ocean depth */}
      {activeFish.map((fish) => (
        <InteractiveFish key={fish.id} fish={fish} />
      ))}

      {/* Swaying kelp & reef silhouettes anchored on ocean floor */}
      {!compact && <SeabedKelpAndReef />}
    </div>
  );
}

export function LandingFooter() {
  return (
    <footer className="border-t border-ocean-200/15 bg-[#03142B] py-5 text-xs text-ocean-200/80">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 sm:flex-row sm:px-6 lg:px-8">
        <WaterTransitionLink
          to="/"
          enableFlood
          className="flex items-center gap-2.5 font-bold text-ocean-50"
        >
          <img
            src="/assets/logos/png/logo-avisa-dark-bg.png"
            alt="Logo Avisa"
            className="h-6 w-auto shrink-0 object-contain"
          />
          <span>AVISA — AI Agent Alokasi &amp; Distribusi TPI</span>
        </WaterTransitionLink>

        <nav className="flex items-center gap-5" aria-label="Navigasi footer">
          {PUBLIC_NAV_LINKS.map((item) => (
            <WaterTransitionLink
              key={item.to}
              to={item.to}
              enableFlood
              className="font-semibold text-ocean-100/85 transition-colors hover:text-teal-bright"
            >
              {item.label}
            </WaterTransitionLink>
          ))}
        </nav>

        <div className="hidden text-ocean-200/70 lg:block">
          Distribute · Communicate · Lock Deal · Adapt
        </div>
      </div>
    </footer>
  );
}
