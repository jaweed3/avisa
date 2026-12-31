interface BubbleSpec {
  left: string;
  size: string;
  dur: string;
  delay: string;
  sway: string;
  alpha: string;
}

const BUBBLE_COUNT = 64;

// Generator deterministik agar 64 gelembung tersebar merata dari dasar sampai puncak <main>
const BUBBLES: readonly BubbleSpec[] = Array.from({ length: BUBBLE_COUNT }, (_, i) => {
  // Sebar merata dengan aksen tambahan di tepi kiri & kanan agar jelas terlihat di samping kartu
  const isLeftEdge = i % 8 === 0;
  const isRightEdge = i % 8 === 4;
  const leftPct = isLeftEdge
    ? 0.8 + ((i * 1.3) % 4.2)
    : isRightEdge
      ? 95 + ((i * 1.1) % 4)
      : 4 + ((i * 37.3) % 92);

  const sizePx = 8 + ((i * 7) % 21); // 8px..28px
  const durSec = 14 + ((i * 5) % 15); // 14s..28s
  // Offset delay proporsional terhadap durasi agar semua ketinggian (0%–100%) terisi sejak load awal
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

export function OceanBubbles() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {BUBBLES.map((bubble, idx) => (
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
    </div>
  );
}

export function LandingFooter() {
  return (
    <footer className="border-t border-ocean-200/15 bg-[#03142B] py-5 text-xs text-ocean-200/80">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6 lg:px-8">
        <div className="flex items-center gap-2.5 font-bold text-ocean-50">
          <img
            src="/assets/logos/png/logo-avisa-dark-bg.png"
            alt="Logo Avisa"
            className="h-6 w-auto shrink-0 object-contain"
          />
          <span>AVISA — AI Agent Alokasi &amp; Distribusi TPI</span>
        </div>
        <div>Distribute · Communicate · Lock Deal · Adapt</div>
      </div>
    </footer>
  );
}
