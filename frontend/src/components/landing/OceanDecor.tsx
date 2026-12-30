import { Waves } from "lucide-react";

interface BubbleSpec {
  left: string;
  size: string;
  dur: string;
  delay: string;
  sway: string;
  alpha: string;
}

const BUBBLES: readonly BubbleSpec[] = [
  { left: "3%", size: "12px", dur: "19s", delay: "-3s", sway: "14px", alpha: "0.45" },
  { left: "6%", size: "7px", dur: "15s", delay: "-11s", sway: "-10px", alpha: "0.38" },
  { left: "10%", size: "18px", dur: "24s", delay: "-6s", sway: "20px", alpha: "0.34" },
  { left: "14%", size: "9px", dur: "17s", delay: "-14s", sway: "-12px", alpha: "0.42" },
  { left: "18%", size: "14px", dur: "21s", delay: "-2s", sway: "16px", alpha: "0.36" },
  { left: "22%", size: "6px", dur: "14s", delay: "-9s", sway: "-8px", alpha: "0.46" },
  { left: "26%", size: "20px", dur: "26s", delay: "-18s", sway: "22px", alpha: "0.28" },
  { left: "30%", size: "10px", dur: "16s", delay: "-4s", sway: "-14px", alpha: "0.42" },
  { left: "34%", size: "15px", dur: "22s", delay: "-13s", sway: "18px", alpha: "0.32" },
  { left: "38%", size: "8px", dur: "15s", delay: "-7s", sway: "-10px", alpha: "0.44" },
  { left: "42%", size: "13px", dur: "20s", delay: "-16s", sway: "15px", alpha: "0.35" },
  { left: "46%", size: "22px", dur: "28s", delay: "-5s", sway: "-20px", alpha: "0.24" },
  { left: "50%", size: "9px", dur: "16s", delay: "-12s", sway: "12px", alpha: "0.4" },
  { left: "54%", size: "16px", dur: "23s", delay: "-1s", sway: "-18px", alpha: "0.32" },
  { left: "58%", size: "7px", dur: "14s", delay: "-10s", sway: "10px", alpha: "0.45" },
  { left: "62%", size: "12px", dur: "18s", delay: "-15s", sway: "-14px", alpha: "0.38" },
  { left: "66%", size: "19px", dur: "25s", delay: "-8s", sway: "18px", alpha: "0.28" },
  { left: "70%", size: "10px", dur: "17s", delay: "-19s", sway: "-12px", alpha: "0.42" },
  { left: "74%", size: "15px", dur: "22s", delay: "-3s", sway: "16px", alpha: "0.34" },
  { left: "78%", size: "8px", dur: "15s", delay: "-11s", sway: "-10px", alpha: "0.46" },
  { left: "82%", size: "21px", dur: "27s", delay: "-6s", sway: "22px", alpha: "0.26" },
  { left: "86%", size: "11px", dur: "18s", delay: "-14s", sway: "-14px", alpha: "0.4" },
  { left: "90%", size: "16px", dur: "21s", delay: "-2s", sway: "16px", alpha: "0.34" },
  { left: "94%", size: "9px", dur: "16s", delay: "-9s", sway: "-12px", alpha: "0.44" },
  { left: "97%", size: "13px", dur: "20s", delay: "-17s", sway: "-14px", alpha: "0.36" },
  { left: "12%", size: "11px", dur: "19s", delay: "-21s", sway: "12px", alpha: "0.38" },
  { left: "48%", size: "11px", dur: "21s", delay: "-23s", sway: "-15px", alpha: "0.36" },
  { left: "84%", size: "7px", dur: "14s", delay: "-20s", sway: "10px", alpha: "0.45" },
];

export function OceanBubbles() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {BUBBLES.map((bubble, idx) => (
        <span
          key={`${bubble.left}-${idx}`}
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
        <div className="flex items-center gap-2 font-bold text-ocean-50">
          <Waves className="h-4 w-4 text-teal-bright" />
          <span>AVISA — AI Agent Alokasi &amp; Distribusi TPI</span>
        </div>
        <div>Distribute · Communicate · Lock Deal · Adapt</div>
      </div>
    </footer>
  );
}
