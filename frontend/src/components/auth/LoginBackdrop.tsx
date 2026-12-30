const LOGIN_BUBBLES = [
  { left: "4%", size: "12px", dur: "18s", delay: "-3s", sway: "12px", alpha: "0.38" },
  { left: "11%", size: "8px", dur: "15s", delay: "-9s", sway: "-10px", alpha: "0.45" },
  { left: "18%", size: "16px", dur: "22s", delay: "-6s", sway: "16px", alpha: "0.3" },
  { left: "34%", size: "10px", dur: "17s", delay: "-12s", sway: "-12px", alpha: "0.36" },
  { left: "58%", size: "14px", dur: "20s", delay: "-4s", sway: "14px", alpha: "0.32" },
  { left: "73%", size: "9px", dur: "16s", delay: "-11s", sway: "-10px", alpha: "0.42" },
  { left: "84%", size: "18px", dur: "24s", delay: "-7s", sway: "18px", alpha: "0.28" },
  { left: "92%", size: "11px", dur: "19s", delay: "-14s", sway: "-14px", alpha: "0.38" },
  { left: "96%", size: "7px", dur: "14s", delay: "-2s", sway: "-8px", alpha: "0.44" },
] as const;

export function LoginBackdrop() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      {/* Deep coastal ocean gradient */}
      <div className="absolute inset-0 bg-gradient-to-br from-ocean-900 via-ocean-800 to-[#0c5f78]" />

      {/* Soft ambient sunlit water glows */}
      <div className="absolute -left-32 -top-32 h-[420px] w-[420px] rounded-full bg-ocean-bright/30 blur-3xl" />
      <div className="absolute -right-24 top-1/4 h-[380px] w-[380px] rounded-full bg-teal-bright/22 blur-3xl" />
      <div className="absolute bottom-12 left-1/3 h-[280px] w-[460px] rounded-full bg-lagoon-teal/20 blur-3xl" />

      {/* Subtle diagonal ocean surface light rays */}
      <svg
        className="absolute inset-x-0 top-0 h-[420px] w-full opacity-25"
        viewBox="0 0 1440 420"
        fill="none"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="loginRay" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#B9E2F5" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#B9E2F5" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon points="180,0 320,0 520,420 260,420" fill="url(#loginRay)" />
        <polygon points="580,0 710,0 920,420 690,420" fill="url(#loginRay)" opacity="0.7" />
        <polygon points="990,0 1160,0 1320,420 1050,420" fill="url(#loginRay)" opacity="0.5" />
      </svg>

      {/* Swimming pelagic fish silhouettes */}
      <div className="avisa-fish-right absolute left-0 top-[18%] opacity-40">
        <svg width="86" height="36" viewBox="0 0 86 36" fill="none">
          <path d="M18 18 C30 4 56 4 74 18 C56 32 30 32 18 18 Z" fill="#55A6D6" />
          <path d="M22 18 L4 8 L8 18 L4 28 Z" fill="#16B8B3" />
          <path d="M48 6 L42 1 L44 9 Z" fill="#55A6D6" />
          <circle cx="62" cy="15" r="2.2" fill="#041A36" />
        </svg>
      </div>

      <div className="avisa-fish-right-slow absolute left-0 top-[72%] opacity-35">
        <svg width="64" height="28" viewBox="0 0 86 36" fill="none">
          <path d="M18 18 C30 4 56 4 74 18 C56 32 30 32 18 18 Z" fill="#16B8B3" />
          <path d="M22 18 L4 8 L8 18 L4 28 Z" fill="#8BC9E8" />
          <circle cx="62" cy="15" r="2.2" fill="#041A36" />
        </svg>
      </div>

      <div className="avisa-fish-left absolute left-0 top-[44%] opacity-30">
        <svg
          width="74"
          height="32"
          viewBox="0 0 86 36"
          fill="none"
          style={{ transform: "scaleX(-1)" }}
        >
          <path d="M18 18 C30 4 56 4 74 18 C56 32 30 32 18 18 Z" fill="#8BC9E8" />
          <path d="M22 18 L4 8 L8 18 L4 28 Z" fill="#0D9B9E" />
          <circle cx="62" cy="15" r="2.2" fill="#041A36" />
        </svg>
      </div>

      {/* Gentle rising underwater bubbles */}
      {LOGIN_BUBBLES.map((bubble, idx) => (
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
            } as React.CSSProperties
          }
        />
      ))}

      {/* Swaying seaweed / kelp plants along left & right ocean floor */}
      <svg
        className="absolute bottom-0 left-0 h-56 w-52 sm:h-72 sm:w-64"
        viewBox="0 0 220 260"
        fill="none"
        aria-hidden="true"
      >
        <path
          className="avisa-kelp-sway"
          d="M36 260 C22 214 54 186 38 142 C24 102 52 72 34 26 C52 62 66 96 52 140 C40 176 68 214 56 260 Z"
          fill="#0D9B9E"
          fillOpacity="0.46"
        />
        <path
          className="avisa-kelp-sway-alt"
          d="M78 260 C68 220 96 196 82 152 C70 116 98 92 86 52 C102 88 110 120 96 156 C86 190 108 222 96 260 Z"
          fill="#16B8B3"
          fillOpacity="0.34"
        />
        <path
          className="avisa-kelp-sway"
          d="M122 260 C114 232 132 214 124 188 C118 166 134 148 128 128 C142 150 144 172 136 194 C130 218 146 236 138 260 Z"
          fill="#0B5F74"
          fillOpacity="0.55"
        />
      </svg>

      <svg
        className="absolute bottom-0 right-0 h-56 w-52 sm:h-72 sm:w-64"
        viewBox="0 0 220 260"
        fill="none"
        aria-hidden="true"
      >
        <path
          className="avisa-kelp-sway-alt"
          d="M180 260 C194 212 162 182 178 138 C192 98 164 68 182 22 C164 60 150 96 164 138 C176 176 148 214 160 260 Z"
          fill="#0D9B9E"
          fillOpacity="0.46"
        />
        <path
          className="avisa-kelp-sway"
          d="M138 260 C150 222 122 194 136 150 C148 114 122 90 134 52 C118 88 110 118 124 156 C134 190 112 220 122 260 Z"
          fill="#16B8B3"
          fillOpacity="0.34"
        />
        <path
          className="avisa-kelp-sway-alt"
          d="M94 260 C102 232 86 212 94 188 C100 166 86 150 90 130 C78 152 76 174 84 196 C90 218 74 236 82 260 Z"
          fill="#0B5F74"
          fillOpacity="0.55"
        />
      </svg>

      {/* Subtle layered waves along bottom edge */}
      <svg
        className="absolute inset-x-0 bottom-0 h-28 w-full overflow-visible sm:h-36"
        viewBox="0 0 1440 160"
        fill="none"
        preserveAspectRatio="none"
      >
        <g className="avisa-wave-drift">
          <path
            d="M-300 76 C-60 44 180 100 420 70 C660 40 900 98 1140 68 C1380 40 1620 92 1860 68 L1860 180 L-300 180 Z"
            fill="#1674B8"
            fillOpacity="0.28"
          />
          <path
            d="M-300 76 C-60 44 180 100 420 70 C660 40 900 98 1140 68 C1380 40 1620 92 1860 68"
            stroke="#B9E2F5"
            strokeOpacity="0.24"
            strokeWidth="2.5"
          />
        </g>
        <g className="avisa-wave-reverse">
          <path
            d="M-300 112 C-60 134 180 86 420 110 C660 134 900 84 1140 110 C1380 134 1620 88 1860 112 L1860 180 L-300 180 Z"
            fill="#041A36"
            fillOpacity="0.6"
          />
        </g>
      </svg>
    </div>
  );
}
