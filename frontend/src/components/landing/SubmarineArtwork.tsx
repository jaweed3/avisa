import { useState, type CSSProperties } from "react";

interface SubmarineArtworkProps {
  idSuffix: string;
  compact?: boolean;
  beamColor?: string;
}

const SUB_BURST_BUBBLES = [
  { bx: "-22px", by: "-38px", size: 7 },
  { bx: "-8px", by: "-54px", size: 10 },
  { bx: "14px", by: "-46px", size: 8 },
  { bx: "26px", by: "-30px", size: 6 },
] as const;

export function SubmarineArtwork({
  idSuffix,
  compact = false,
  beamColor = "#FEF08A",
}: SubmarineArtworkProps) {
  const [pingKey, setPingKey] = useState(0);

  return (
    <button
      type="button"
      onClick={() => setPingKey((prev) => prev + 1)}
      aria-label="Kapal selam ekspedisi Avisa — klik untuk kirim sinyal sonar"
      title="Klik untuk memancarkan sonar"
      className="group relative block cursor-pointer select-none rounded-full bg-transparent p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-bright"
    >
      <svg
        viewBox="0 0 220 108"
        className={
          compact
            ? "h-12 w-24 overflow-visible drop-shadow-[0_10px_20px_rgba(2,16,36,0.72)]"
            : "h-24 w-48 overflow-visible drop-shadow-[0_16px_28px_rgba(2,16,36,0.78)]"
        }
        fill="none"
      >
        <defs>
          <linearGradient id={`subHullTop-${idSuffix}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#16B8B3" />
            <stop offset="52%" stopColor="#0D8FA3" />
            <stop offset="100%" stopColor="#0B4F8A" />
          </linearGradient>
          <linearGradient id={`subHullBottom-${idSuffix}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#083E6E" />
            <stop offset="100%" stopColor="#041A36" />
          </linearGradient>
          <linearGradient id={`subBeam-${idSuffix}`} x1="0" y1="0.5" x2="1" y2="0.5">
            <stop offset="0%" stopColor={beamColor} stopOpacity="0.65" />
            <stop offset="55%" stopColor="#5EEAD4" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#5EEAD4" stopOpacity="0" />
          </linearGradient>
          <radialGradient id={`subPorthole-${idSuffix}`} cx="38%" cy="34%" r="65%">
            <stop offset="0%" stopColor="#FFFBEB" />
            <stop offset="55%" stopColor="#FEF08A" />
            <stop offset="100%" stopColor="#F59E0B" />
          </radialGradient>
        </defs>

        {/* Inner floating wrapper (keeps SVG CSS transform isolated from GSAP outer transforms) */}
        <g className="avisa-sub-float">
          {/* Volumetric Headlamp Light Cone (points right toward nose) */}
          <polygon
            points="146,54 220,20 220,90"
            fill={`url(#subBeam-${idSuffix})`}
            className="avisa-beam-breathe pointer-events-none"
          />

          {/* Interactive Click Sonar Wave */}
          {pingKey > 0 && (
            <g key={pingKey} transform="translate(104, 56)">
              <circle
                cx="0"
                cy="0"
                r="26"
                stroke="#5EEAD4"
                strokeWidth="2.4"
                fill="none"
                className="avisa-sonar-wave"
              />
            </g>
          )}

          {/* Rear Wake Micro-Lines */}
          <g opacity="0.45" stroke="#B9E2F5" strokeLinecap="round">
            <line x1="2" y1="53" x2="11" y2="53" strokeWidth="2" />
            <line x1="5" y1="61" x2="13" y2="61" strokeWidth="1.6" />
            <line x1="6" y1="68" x2="12" y2="68" strokeWidth="1.3" />
          </g>

          {/* Tail Stabilizer Fins & Rudder */}
          <path d="M24 44 L36 33 L44 46 Z" fill="#062C56" />
          <path d="M24 72 L36 83 L44 70 Z" fill="#062C56" />
          <rect x="20" y="54" width="12" height="8" rx="3" fill="#0B4F8A" />

          {/* Spinning Rear Propeller (nested inner <g> per AGENTS.md SVG transform rule) */}
          <g transform="translate(18, 58)">
            <g className="avisa-propeller-spin">
              <ellipse cx="0" cy="-9" rx="2.6" ry="8.5" fill="#EA5D4A" />
              <ellipse cx="0" cy="9" rx="2.6" ry="8.5" fill="#EA5D4A" />
              <circle cx="0" cy="0" r="3.2" fill="#E2F3FC" />
            </g>
          </g>

          {/* Periscope & Mast */}
          <path
            d="M84 26 L84 12 Q84 8 88 8 L97 8"
            stroke="#062C56"
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="94" y="4.5" width="7" height="7" rx="2" fill="#16B8B3" />
          <circle cx="101" cy="8" r="2.2" fill="#FEF08A" />
          <line x1="74" y1="26" x2="74" y2="15" stroke="#B9E2F5" strokeWidth="2" />
          <circle cx="74" cy="14" r="2.4" fill="#EA5D4A" />

          {/* Conning Tower (echoes Hero Lighthouse coral & navy stripes) */}
          <path
            d="M62 39 L67 24 Q68.5 20 73 20 L93 20 Q97 20 99 24 L105 39 Z"
            fill="#0B4F8A"
            stroke="#B9E2F5"
            strokeOpacity="0.45"
            strokeWidth="1.2"
          />
          <path d="M65.5 31 L101.5 31 L103 36 L64 36 Z" fill="#EA5D4A" />
          <rect x="75" y="23.5" width="16" height="4.5" rx="2" fill="#E2F3FC" fillOpacity="0.85" />

          {/* Main Submarine Pressure Hull */}
          <path
            d="M30 58 C30 41 49 34 86 34 C124 34 150 42 150 58 C150 74 124 82 86 82 C49 82 30 75 30 58 Z"
            fill={`url(#subHullTop-${idSuffix})`}
          />
          {/* Deep Navy Lower Belly Shading */}
          <path
            d="M31 61 C36 74 56 82 86 82 C122 82 146 74 149 61 C124 67 60 67 31 61 Z"
            fill={`url(#subHullBottom-${idSuffix})`}
          />
          {/* Specular Top Rim Highlight */}
          <path
            d="M46 41 C66 36.5 106 36.5 134 43"
            stroke="#E2F3FC"
            strokeOpacity="0.58"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {/* Bright Coral + Sky Trim Band */}
          <path
            d="M34 57 C66 60 116 60 147 56"
            stroke="#E2F3FC"
            strokeOpacity="0.35"
            strokeWidth="1.5"
          />
          <path
            d="M126 42 C136 45.5 143 50.5 146 57.5 C143 65 136 70 126 73.5"
            stroke="#EA5D4A"
            strokeWidth="3.6"
            strokeLinecap="round"
          />

          {/* Three Illuminated Cabin Portholes */}
          {[62, 86, 110].map((cx) => (
            <g key={cx}>
              <circle cx={cx} cy="56" r="8.6" fill="#062C56" stroke="#B9E2F5" strokeWidth="1.4" />
              <circle cx={cx} cy="56" r="5.9" fill={`url(#subPorthole-${idSuffix})`} />
              <circle cx={cx - 1.8} cy="54" r="1.5" fill="#FFFFFF" fillOpacity="0.88" />
            </g>
          ))}

          {/* Bow Headlamp Housing */}
          <path d="M144 49 L152 51 L152 65 L144 67 Z" fill="#062C56" />
          <ellipse cx="151" cy="58" rx="2.6" ry="6.2" fill="#FEF08A" />

          {/* Lower Hydroplane Dive Fin */}
          <path
            d="M74 75 L98 75 L92 84 L68 84 Z"
            fill="#1674B8"
            stroke="#B9E2F5"
            strokeOpacity="0.45"
            strokeWidth="1"
          />
        </g>
      </svg>

      {/* Click Bubble Burst */}
      {pingKey > 0 &&
        SUB_BURST_BUBBLES.map((bubble, idx) => (
          <span
            key={`${pingKey}-${idx}`}
            className="avisa-burst-bubble pointer-events-none absolute left-1/2 top-1/2 rounded-full border border-ocean-50/80 bg-teal-bright/40"
            style={
              {
                width: bubble.size,
                height: bubble.size,
                "--bx": bubble.bx,
                "--by": bubble.by,
              } as CSSProperties
            }
          />
        ))}
    </button>
  );
}
