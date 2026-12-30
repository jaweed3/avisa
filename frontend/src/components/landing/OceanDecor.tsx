import { Waves } from "lucide-react";

const BUBBLES = [
  { left: "7%", size: "10px", dur: "11s", delay: "0s" },
  { left: "24%", size: "7px", dur: "9s", delay: "2s" },
  { left: "51%", size: "12px", dur: "13s", delay: "1s" },
  { left: "76%", size: "9px", dur: "10s", delay: "3.2s" },
  { left: "91%", size: "13px", dur: "14s", delay: "1.6s" },
] as const;

export function OceanBubbles() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {BUBBLES.map((bubble) => (
        <span
          key={bubble.left}
          className="avisa-bubble"
          style={
            {
              left: bubble.left,
              width: bubble.size,
              height: bubble.size,
              "--dur": bubble.dur,
              "--delay": bubble.delay,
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
        <div className="flex items-center gap-2 font-bold text-ocean-50">
          <Waves className="h-4 w-4 text-teal-bright" />
          <span>AVISA — AI Agent Alokasi &amp; Distribusi TPI</span>
        </div>
        <div>Distribute · Communicate · Lock Deal · Adapt</div>
      </div>
    </footer>
  );
}
