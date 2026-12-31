import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { gsap } from "../../lib/gsap";
import { useWaterTransitionStore } from "../../stores/waterTransition.store";

const FLOOD_BUBBLES = [
  { left: "6%", top: "14%", size: 10, alpha: 0.55 },
  { left: "14%", top: "24%", size: 16, alpha: 0.42 },
  { left: "22%", top: "11%", size: 8, alpha: 0.6 },
  { left: "31%", top: "30%", size: 12, alpha: 0.4 },
  { left: "40%", top: "16%", size: 18, alpha: 0.36 },
  { left: "48%", top: "26%", size: 9, alpha: 0.5 },
  { left: "57%", top: "13%", size: 14, alpha: 0.48 },
  { left: "64%", top: "28%", size: 11, alpha: 0.38 },
  { left: "72%", top: "15%", size: 20, alpha: 0.34 },
  { left: "80%", top: "25%", size: 9, alpha: 0.54 },
  { left: "88%", top: "12%", size: 15, alpha: 0.46 },
  { left: "94%", top: "22%", size: 11, alpha: 0.52 },
  { left: "18%", top: "48%", size: 12, alpha: 0.25 },
  { left: "36%", top: "58%", size: 16, alpha: 0.2 },
  { left: "54%", top: "45%", size: 10, alpha: 0.28 },
  { left: "76%", top: "52%", size: 14, alpha: 0.22 },
] as const;

export function WaterFloodOverlay() {
  const status = useWaterTransitionStore((s) => s.status);
  const triggerId = useWaterTransitionStore((s) => s.triggerId);
  const setStatus = useWaterTransitionStore((s) => s.setStatus);
  const reset = useWaterTransitionStore((s) => s.reset);
  const navigate = useNavigate();

  const overlayRef = useRef<HTMLDivElement>(null);
  const curtainRef = useRef<HTMLDivElement>(null);
  const backWaveRef = useRef<SVGSVGElement>(null);
  const frontWaveRef = useRef<SVGSVGElement>(null);
  const bubblesRef = useRef<HTMLDivElement>(null);
  const navigateRef = useRef(navigate);

  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  useEffect(() => {
    if (triggerId === 0) return;

    const targetPath = useWaterTransitionStore.getState().targetPath;
    if (!targetPath) {
      reset();
      return;
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      void navigateRef.current(targetPath);
      reset();
      return;
    }

    const overlay = overlayRef.current;
    const curtain = curtainRef.current;
    if (!overlay || !curtain) {
      void navigateRef.current(targetPath);
      reset();
      return;
    }

    const tl = gsap.timeline({
      onComplete: () => {
        gsap.set(overlay, { clearProps: "opacity" });
        gsap.set(curtain, { clearProps: "transform" });
        reset();
      },
    });

    tl.set(overlay, { opacity: 1 })
      .set(curtain, { yPercent: 0, y: "102vh" })
      .fromTo(curtain, { y: "102vh" }, { y: "-26vh", duration: 0.62, ease: "power3.inOut" }, 0);

    if (backWaveRef.current) {
      tl.fromTo(
        backWaveRef.current,
        { xPercent: -5 },
        { xPercent: 5, duration: 0.68, ease: "sine.inOut" },
        0,
      );
    }

    if (frontWaveRef.current) {
      tl.fromTo(
        frontWaveRef.current,
        { xPercent: 4 },
        { xPercent: -4, duration: 0.68, ease: "sine.inOut" },
        0,
      );
    }

    if (bubblesRef.current) {
      const bubbleNodes = bubblesRef.current.querySelectorAll<HTMLElement>("[data-flood-bubble]");
      if (bubbleNodes.length > 0) {
        tl.fromTo(
          bubbleNodes,
          { y: 42, opacity: 0 },
          {
            y: -54,
            opacity: 1,
            duration: 0.58,
            stagger: { amount: 0.18, from: "random" },
            ease: "power2.out",
          },
          0.08,
        );
      }
    }

    // Switch route while the entire viewport is fully submerged in ocean water
    tl.add(() => {
      void navigateRef.current(targetPath);
      setStatus("revealing");
    }, 0.62);

    // Brief hold for paint, then seamlessly dissolve into LoginBackdrop's ocean gradient
    tl.to(overlay, { opacity: 0, duration: 0.52, ease: "power2.out" }, 0.72);

    return () => {
      tl.kill();
    };
  }, [triggerId, reset, setStatus]);

  const isActive = status !== "idle";

  return (
    <div
      ref={overlayRef}
      aria-hidden="true"
      className={`fixed inset-0 z-[100] overflow-hidden ${
        isActive ? "block" : "hidden"
      } ${status === "rising" ? "pointer-events-auto" : "pointer-events-none"}`}
    >
      <div
        ref={curtainRef}
        className="absolute inset-x-0 top-0 flex h-[138vh] flex-col will-change-transform"
      >
        {/* Layered rising ocean wave crest */}
        <div className="relative h-[24vh] min-h-[140px] max-h-[240px] w-full shrink-0 overflow-hidden">
          <svg
            ref={backWaveRef}
            className="absolute inset-x-[-8%] bottom-0 h-full w-[116%]"
            viewBox="0 0 1440 200"
            fill="none"
            preserveAspectRatio="none"
          >
            <path
              d="M-240 86 C-40 28 160 132 360 72 C560 14 760 128 960 68 C1160 12 1360 126 1680 74 L1680 220 L-240 220 Z"
              fill="#16B8B3"
              fillOpacity="0.88"
            />
            <path
              d="M-240 86 C-40 28 160 132 360 72 C560 14 760 128 960 68 C1160 12 1360 126 1680 74"
              stroke="#E2F3FC"
              strokeOpacity="0.7"
              strokeWidth="4"
            />
          </svg>

          <svg
            ref={frontWaveRef}
            className="absolute inset-x-[-8%] bottom-[-2px] h-[86%] w-[116%]"
            viewBox="0 0 1440 200"
            fill="none"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="floodCrestGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1674B8" />
                <stop offset="55%" stopColor="#0B4F8A" />
                <stop offset="100%" stopColor="#062C56" />
              </linearGradient>
            </defs>
            <path
              d="M-240 106 C-20 42 180 146 400 84 C620 24 840 136 1060 78 C1280 22 1480 132 1680 86 L1680 220 L-240 220 Z"
              fill="url(#floodCrestGrad)"
            />
            <path
              d="M-240 106 C-20 42 180 146 400 84 C620 24 840 136 1060 78 C1280 22 1480 132 1680 86"
              stroke="#B9E2F5"
              strokeOpacity="0.9"
              strokeWidth="5"
            />
          </svg>
        </div>

        {/* Full-screen deep coastal ocean body aligned with LoginBackdrop */}
        <div className="relative -mt-1 flex-1 bg-gradient-to-br from-ocean-900 via-ocean-800 to-[#0c5f78]">
          <div className="absolute -left-24 top-0 h-80 w-80 rounded-full bg-ocean-bright/30 blur-3xl" />
          <div className="absolute -right-24 top-20 h-80 w-80 rounded-full bg-teal-bright/25 blur-3xl" />
          <div ref={bubblesRef} className="absolute inset-0 overflow-hidden">
            {FLOOD_BUBBLES.map((bubble, idx) => (
              <span
                key={idx}
                data-flood-bubble
                className="absolute rounded-full border border-white/40 bg-ocean-50/25"
                style={{
                  left: bubble.left,
                  top: bubble.top,
                  width: bubble.size,
                  height: bubble.size,
                  opacity: bubble.alpha,
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
