import { Cpu, Lock, ShieldCheck } from "lucide-react";

function HarborDefs({ suffix }: { suffix: string }) {
  return (
    <defs>
      <linearGradient id={`avisaBeamLeft-${suffix}`} x1="1" y1="0.5" x2="0" y2="0.5">
        <stop offset="0%" stopColor="#FEF08A" stopOpacity="0.68" />
        <stop offset="100%" stopColor="#FEF08A" stopOpacity="0" />
      </linearGradient>
      <linearGradient id={`avisaBeamRight-${suffix}`} x1="0" y1="0.5" x2="1" y2="0.5">
        <stop offset="0%" stopColor="#FEF08A" stopOpacity="0.52" />
        <stop offset="100%" stopColor="#FEF08A" stopOpacity="0" />
      </linearGradient>
      <linearGradient id={`avisaIslandHill-${suffix}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#1D9490" />
        <stop offset="55%" stopColor="#0D6E73" />
        <stop offset="100%" stopColor="#084B57" />
      </linearGradient>
      <linearGradient id={`avisaIslandBack-${suffix}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#5AA9C9" />
        <stop offset="100%" stopColor="#287BA5" />
      </linearGradient>
    </defs>
  );
}

function IslandAndLighthouse({ suffix, withParallax }: { suffix: string; withParallax: boolean }) {
  return (
    <>
      {/* Distant birds near lighthouse peak */}
      <g className="avisa-gull-glide" opacity="0.72">
        <path
          d="M1040 88 Q1049 78 1058 88 Q1067 78 1076 88"
          stroke="#0B4F8A"
          strokeWidth="2.5"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M1325 110 Q1333 101 1341 110 Q1349 101 1357 110"
          stroke="#0B4F8A"
          strokeWidth="2.2"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M1092 128 Q1098 121 1105 128 Q1112 121 1118 128"
          stroke="#1674B8"
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
        />
      </g>

      {/* Distant ridge behind main island */}
      <path
        {...(withParallax ? { "data-parallax": "island-back" } : {})}
        d="M875 410 Q975 290 1118 308 Q1218 228 1365 278 Q1415 294 1450 282 L1450 440 L875 440 Z"
        fill={`url(#avisaIslandBack-${suffix})`}
        opacity="0.52"
      />

      <g {...(withParallax ? { "data-parallax": "island-main" } : {})}>
        {/* Lighthouse warm beam sweep */}
        <g className="avisa-beacon">
          <polygon points="1202,94 780,22 780,168" fill={`url(#avisaBeamLeft-${suffix})`} />
          <polygon points="1224,94 1450,48 1450,152" fill={`url(#avisaBeamRight-${suffix})`} />
        </g>

        {/* Large Main Coastal Island (right bottom) */}
        <path
          d="M930 416 Q970 322 1075 292 Q1142 232 1245 234 Q1332 236 1400 292 Q1432 312 1450 304 L1450 445 L925 445 Z"
          fill={`url(#avisaIslandHill-${suffix})`}
        />
        {/* Sunlit cliff ridge */}
        <path
          d="M1095 282 Q1162 234 1244 238 Q1292 242 1330 280 Q1265 266 1200 272 Q1142 276 1095 282 Z"
          fill="#26B0AA"
          opacity="0.48"
        />
        {/* Warm sandy beach shoreline */}
        <path
          d="M925 410 Q1048 390 1190 398 Q1332 406 1450 388 L1450 440 L920 440 Z"
          fill="#EFE5CE"
        />
        <path
          d="M930 420 Q1075 404 1225 412 Q1348 418 1450 404 L1450 445 L925 445 Z"
          fill="#D7C7A3"
          opacity="0.68"
        />

        {/* Coastal trees & TPI harbor shed */}
        <g>
          <path d="M1035 322 Q1048 276 1062 322 Z" fill="#0B5763" />
          <path d="M1060 328 Q1076 268 1092 328 Z" fill="#0E6D76" />
          <path d="M1292 302 Q1308 250 1326 302 Z" fill="#0B5763" />
          <path d="M1320 312 Q1334 268 1348 312 Z" fill="#0E6D76" />
          <rect x="1014" y="348" width="76" height="44" rx="2" fill="#E2F3FC" />
          <polygon points="1004,350 1052,320 1100,350" fill="#0B4F8A" />
          <rect x="1038" y="366" width="22" height="26" rx="1" fill="#062C56" />
          <rect x="1068" y="360" width="13" height="12" rx="1" fill="#1674B8" />
        </g>

        {/* Prominent Tall Lighthouse */}
        <g>
          <rect x="1156" y="232" width="110" height="28" rx="4" fill="#0B4F8A" />
          <rect x="1166" y="222" width="90" height="14" rx="3" fill="#B9E2F5" />
          <polygon points="1176,224 1194,104 1228,104 1246,224" fill="#FFFFFF" />
          <polygon points="1181,192 1186,162 1236,162 1241,192" fill="#EA5D4A" />
          <polygon points="1188,138 1192,114 1230,114 1234,138" fill="#EA5D4A" />
          <polygon points="1211,224 1211,104 1228,104 1246,224" fill="#062C56" opacity="0.14" />
          <rect x="1203" y="200" width="16" height="24" rx="8" fill="#062C56" />
          <rect x="1206" y="146" width="10" height="12" rx="2" fill="#0B4F8A" />
          <rect x="1179" y="96" width="64" height="10" rx="2" fill="#062C56" />
          <line x1="1184" y1="86" x2="1184" y2="96" stroke="#062C56" strokeWidth="2.4" />
          <line x1="1238" y1="86" x2="1238" y2="96" stroke="#062C56" strokeWidth="2.4" />
          <line x1="1184" y1="86" x2="1238" y2="86" stroke="#062C56" strokeWidth="2.4" />
          <rect x="1193" y="66" width="36" height="30" rx="2" fill="#FEF08A" />
          <rect x="1193" y="66" width="36" height="30" rx="2" stroke="#062C56" strokeWidth="2.8" />
          <line x1="1211" y1="66" x2="1211" y2="96" stroke="#062C56" strokeWidth="2.2" />
          <path d="M1188 68 Q1211 36 1234 68 Z" fill="#0B4F8A" />
          <line x1="1211" y1="26" x2="1211" y2="44" stroke="#062C56" strokeWidth="3.2" />
          <circle cx="1211" cy="24" r="5" fill="#EA5D4A" />
        </g>
      </g>
    </>
  );
}

function FrontWaves() {
  return (
    <>
      <g className="avisa-wave-reverse">
        <path
          d="M-1200 426 C-960 456 -720 392 -480 426 C-240 456 0 394 240 424 C480 454 720 392 960 424 C1200 454 1440 396 1680 424 C1920 452 2160 400 2440 428 L2440 520 L-1200 520 Z"
          fill="#1674B8"
          fillOpacity="0.92"
        />
        <path
          d="M-1200 426 C-960 456 -720 392 -480 426 C-240 456 0 394 240 424 C480 454 720 392 960 424 C1200 454 1440 396 1680 424 C1920 452 2160 400 2440 428"
          stroke="#FFFFFF"
          strokeOpacity="0.45"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
      </g>
      <g className="avisa-wave-front">
        <path
          d="M-1200 448 C-960 424 -720 468 -480 442 C-240 420 0 466 240 440 C480 420 720 466 960 442 C1200 422 1440 464 1680 442 C1920 424 2160 464 2440 444 L2440 520 L-1200 520 Z"
          fill="#1063A6"
        />
        <path
          d="M-1200 448 C-960 424 -720 468 -480 442 C-240 420 0 466 240 440 C480 420 720 466 960 442 C1200 422 1440 464 1680 442 C1920 424 2160 464 2440 444"
          stroke="#B9E2F5"
          strokeOpacity="0.5"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </g>
    </>
  );
}

function BackWave() {
  return (
    <g className="avisa-wave-drift">
      <path
        d="M-1200 412 C-960 376 -720 428 -480 398 C-240 370 0 424 240 398 C480 372 720 424 960 396 C1200 370 1440 422 1680 396 C1920 372 2160 418 2440 398 L2440 520 L-1200 520 Z"
        fill="#2A8FD1"
        fillOpacity="0.78"
      />
      <path
        d="M-1200 412 C-960 376 -720 428 -480 398 C-240 370 0 424 240 398 C480 372 720 424 960 396 C1200 370 1440 422 1680 396 C1920 372 2160 418 2440 398"
        stroke="#E2F3FC"
        strokeOpacity="0.52"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </g>
  );
}

export function HeroHarborArtwork() {
  return (
    <>
      {/* Mobile: focused island + lighthouse + waves only (no cramped tiny boats) */}
      <svg
        className="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-[310px] w-full overflow-visible sm:h-[360px] md:hidden"
        viewBox="900 -10 550 490"
        fill="none"
        preserveAspectRatio="xMidYMax meet"
        aria-hidden="true"
      >
        <HarborDefs suffix="m" />
        <IslandAndLighthouse suffix="m" withParallax={false} />
        <BackWave />
        <FrontWaves />
      </svg>

      {/* Desktop: full harbor panorama with pier, 3 docked boats & GSAP patrol boat */}
      <svg
        data-harbor-svg
        className="pointer-events-none absolute inset-x-0 bottom-0 z-0 hidden h-[440px] w-full overflow-visible md:block lg:h-[520px]"
        viewBox="0 -30 1440 510"
        fill="none"
        preserveAspectRatio="xMaxYMax meet"
        aria-hidden="true"
      >
        <HarborDefs suffix="d" />
        <IslandAndLighthouse suffix="d" withParallax />

        {/* Wooden Pier / Dermaga extending left from island */}
        <g>
          <rect x="795" y="394" width="13" height="54" fill="#062C56" />
          <rect x="850" y="394" width="13" height="54" fill="#062C56" />
          <rect x="905" y="394" width="13" height="54" fill="#062C56" />
          <rect x="960" y="394" width="13" height="54" fill="#062C56" />
          <rect x="786" y="384" width="248" height="14" rx="3" fill="#0B4F8A" />
          <rect x="786" y="381" width="248" height="5" rx="2" fill="#E2F3FC" opacity="0.88" />
          <rect x="802" y="373" width="8" height="10" rx="1" fill="#062C56" />
          <rect x="892" y="373" width="8" height="10" rx="1" fill="#062C56" />
          <rect x="982" y="373" width="8" height="10" rx="1" fill="#062C56" />
        </g>

        <BackWave />

        {/* Docked Fishing Boats (bersandar di dermaga kanan bawah) */}
        <g transform="translate(792, 340)">
          <g className="avisa-docked-bob-slow">
            <line
              x1="6"
              y1="54"
              x2="-4"
              y2="38"
              stroke="#062C56"
              strokeWidth="1.6"
              opacity="0.55"
            />
            <rect x="44" y="4" width="3.5" height="38" fill="#062C56" />
            <polygon points="47.5,6 64,13 47.5,20" fill="#16B8B3" />
            <rect x="24" y="24" width="26" height="18" rx="2" fill="#FFFFFF" />
            <rect x="28" y="28" width="9" height="7" rx="1" fill="#0B4F8A" />
            <path d="M2 42 L88 42 L75 59 L14 59 Z" fill="#0B4F8A" />
            <path d="M6 47 L84 47 L80 52 L9 52 Z" fill="#16B8B3" />
          </g>
        </g>

        <g transform="translate(904, 326)">
          <g className="avisa-docked-bob">
            <rect x="54" y="0" width="4" height="48" fill="#062C56" />
            <line
              x1="56"
              y1="5"
              x2="10"
              y2="48"
              stroke="#062C56"
              strokeWidth="1.5"
              opacity="0.55"
            />
            <polygon points="58,2 78,9 58,16" fill="#EA5D4A" />
            <rect x="28" y="28" width="36" height="22" rx="3" fill="#FFFFFF" />
            <rect x="33" y="33" width="12" height="8" rx="1" fill="#0B4F8A" />
            <rect x="49" y="33" width="10" height="8" rx="1" fill="#0D9B9E" />
            <rect x="24" y="24" width="44" height="5" rx="2" fill="#0B4F8A" />
            <path d="M0 50 L114 50 L96 70 L14 70 Z" fill="#FFFFFF" />
            <path d="M4 56 L109 56 L103 63 L8 63 Z" fill="#0B4F8A" />
            <path d="M8 63 L103 63 L96 70 L14 70 Z" fill="#EA5D4A" />
          </g>
        </g>

        <g transform="translate(1284, 370)">
          <g className="avisa-docked-bob-fast">
            <rect x="24" y="8" width="2.8" height="22" fill="#062C56" />
            <polygon points="26.8,10 38,14 26.8,18" fill="#FFFFFF" />
            <path d="M2 28 L68 28 L56 42 L12 42 Z" fill="#0D9B9E" />
            <path d="M6 31 L64 31 L60 36 L9 36 Z" fill="#E2F3FC" opacity="0.82" />
          </g>
        </g>

        {/* Animated Fishing Boat Sailing LEFT <-> RIGHT (GSAP timeline) */}
        <g data-boat="patrol">
          <g transform="translate(0, 358)">
            <g data-boat="bob">
              <g data-boat="flip">
                <path d="M-48 66 Q-22 60 2 64 Q-16 68 -42 72 Z" fill="#FFFFFF" opacity="0.68" />
                <path d="M-84 70 Q-48 65 -18 69 Q-42 73 -76 75 Z" fill="#E2F3FC" opacity="0.5" />
                <rect x="52" y="0" width="4" height="50" fill="#062C56" />
                <polygon points="56,6 56,42 94,42" fill="#FFFFFF" opacity="0.95" />
                <polygon points="52,12 52,42 20,42" fill="#B9E2F5" opacity="0.92" />
                <polygon points="56,2 74,7 56,12" fill="#EA5D4A" />
                <rect x="26" y="32" width="32" height="18" rx="3" fill="#E2F3FC" />
                <rect x="40" y="36" width="12" height="8" rx="1" fill="#0B4F8A" />
                <path d="M0 48 L110 48 L122 41 L102 68 L12 68 Z" fill="#0B4F8A" />
                <path d="M4 54 L111 54 L106 60 L8 60 Z" fill="#16B8B3" />
                <path d="M8 60 L106 60 L102 68 L12 68 Z" fill="#062C56" />
              </g>
            </g>
          </g>
        </g>

        <FrontWaves />
      </svg>
    </>
  );
}

export function HeroMetricsStrip() {
  return (
    <div
      id="hero-ocean-edge"
      className="relative z-20 border-t border-ocean-200/15 bg-[#1063A6] py-4"
    >
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-3 px-4 sm:grid-cols-3 sm:px-6 lg:px-8">
        <div
          data-hero-metric
          className="flex items-center gap-3 rounded-2xl border border-ocean-200/25 bg-ocean-600/80 px-4 py-3"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ocean-bright text-white">
            <Cpu className="h-4 w-4" />
          </span>
          <div>
            <strong className="block text-sm leading-tight text-white">
              14 Tool Agent Terukur
            </strong>
            <span className="text-xs text-ocean-100">
              Goal, thinking &amp; tool call tersimpan di trace
            </span>
          </div>
        </div>
        <div
          data-hero-metric
          className="flex items-center gap-3 rounded-2xl border border-teal-bright/35 bg-ocean-600/80 px-4 py-3"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lagoon-teal text-white">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div>
            <strong className="block text-sm leading-tight text-white">
              Approval Gate di Server
            </strong>
            <span className="text-xs text-ocean-100">
              Harga, batas nego &amp; izin dikunci kode backend
            </span>
          </div>
        </div>
        <div
          data-hero-metric
          className="flex items-center gap-3 rounded-2xl border border-lock-green/35 bg-ocean-600/80 px-4 py-3"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lock-green text-white">
            <Lock className="h-4 w-4" />
          </span>
          <div>
            <strong className="block text-sm leading-tight text-white">
              Kunci Deal Transaksional
            </strong>
            <span className="text-xs text-ocean-100">
              Reservasi DB mencegah satu batch terjual ganda
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
