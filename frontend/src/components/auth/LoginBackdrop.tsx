const LOGIN_BUBBLES = [
  { left: "4%", size: "12px", dur: "18s", delay: "-3s", sway: "12px", alpha: "0.35" },
  { left: "11%", size: "8px", dur: "15s", delay: "-9s", sway: "-10px", alpha: "0.42" },
  { left: "20%", size: "16px", dur: "22s", delay: "-6s", sway: "16px", alpha: "0.28" },
  { left: "34%", size: "10px", dur: "17s", delay: "-12s", sway: "-12px", alpha: "0.34" },
  { left: "58%", size: "14px", dur: "20s", delay: "-4s", sway: "14px", alpha: "0.3" },
  { left: "73%", size: "9px", dur: "16s", delay: "-11s", sway: "-10px", alpha: "0.4" },
  { left: "84%", size: "18px", dur: "24s", delay: "-7s", sway: "18px", alpha: "0.26" },
  { left: "93%", size: "11px", dur: "19s", delay: "-14s", sway: "-14px", alpha: "0.36" },
  { left: "97%", size: "7px", dur: "14s", delay: "-2s", sway: "-8px", alpha: "0.42" },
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

      {/* Subtle layered waves along bottom edge */}
      <svg
        className="absolute inset-x-0 bottom-0 h-32 w-full overflow-visible sm:h-40"
        viewBox="0 0 1440 160"
        fill="none"
        preserveAspectRatio="none"
      >
        <g className="avisa-wave-drift">
          <path
            d="M-300 72 C-60 40 180 96 420 66 C660 36 900 94 1140 64 C1380 36 1620 88 1860 64 L1860 180 L-300 180 Z"
            fill="#1674B8"
            fillOpacity="0.32"
          />
          <path
            d="M-300 72 C-60 40 180 96 420 66 C660 36 900 94 1140 64 C1380 36 1620 88 1860 64"
            stroke="#B9E2F5"
            strokeOpacity="0.28"
            strokeWidth="2.5"
          />
        </g>
        <g className="avisa-wave-reverse">
          <path
            d="M-300 108 C-60 132 180 82 420 106 C660 132 900 80 1140 108 C1380 132 1620 84 1860 110 L1860 180 L-300 180 Z"
            fill="#041A36"
            fillOpacity="0.58"
          />
        </g>
      </svg>
    </div>
  );
}
