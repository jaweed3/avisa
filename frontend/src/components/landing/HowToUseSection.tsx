import { LayoutDashboard, Smartphone } from "lucide-react";
import { useRef, useState } from "react";
import { gsap, useGSAP } from "../../lib/gsap";
import { HOW_TO_USE_STEPS, type HowToUseRole } from "./landingData";

export function HowToUseSection() {
  const [activeRole, setActiveRole] = useState<HowToUseRole>("pelelang");
  const listRef = useRef<HTMLDivElement>(null);
  const steps = HOW_TO_USE_STEPS[activeRole];

  useGSAP(
    () => {
      if (!listRef.current) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      gsap.fromTo(
        listRef.current.querySelectorAll("[data-step-item]"),
        { y: 12, opacity: 0.2 },
        {
          y: 0,
          opacity: 1,
          duration: 0.36,
          stagger: 0.05,
          ease: "power2.out",
          clearProps: "transform,opacity",
        },
      );
    },
    { dependencies: [activeRole] },
  );

  return (
    <section id="cara-pakai" className="relative z-10 py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div data-anim="section-heading" className="mb-8 text-center">
          <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
            Cara Pakai Aplikasi Langkah demi Langkah
          </h2>
          <p className="mx-auto mt-2.5 max-w-2xl text-sm leading-relaxed text-ocean-100/90">
            Pilih peran di bawah untuk melihat urutan pemakaian nyata dari masuk pertama hingga
            transaksi terkunci dan tercatat.
          </p>

          <div
            role="tablist"
            aria-label="Pilih peran panduan pemakaian"
            className="mt-6 inline-flex flex-wrap justify-center gap-1 rounded-full border border-ocean-200/25 bg-ocean-900/70 p-1 shadow-md"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeRole === "pelelang"}
              onClick={() => setActiveRole("pelelang")}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold transition-colors sm:text-sm ${
                activeRole === "pelelang"
                  ? "bg-lagoon-teal text-white"
                  : "text-ocean-100 hover:bg-white/10 hover:text-white"
              }`}
            >
              <LayoutDashboard className="h-4 w-4" />
              <span>Sebagai Pelelang TPI</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeRole === "mitra"}
              onClick={() => setActiveRole("mitra")}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold transition-colors sm:text-sm ${
                activeRole === "mitra"
                  ? "bg-lagoon-teal text-white"
                  : "text-ocean-100 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Smartphone className="h-4 w-4" />
              <span>Sebagai Mitra Pembeli</span>
            </button>
          </div>
        </div>

        <div ref={listRef} className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
          {steps.map((item) => (
            <div key={`${activeRole}-${item.step}`} data-step-item>
              <article className="avisa-glass-card flex h-full flex-col justify-between rounded-2xl p-5">
                <div>
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-ocean-bright/85 font-display text-sm font-extrabold text-white tabular-nums">
                    {item.step}
                  </span>
                  <h3 className="mt-3.5 text-base font-extrabold leading-snug tracking-[-0.015em] text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-ocean-100/90">{item.desc}</p>
                </div>
                <p className="mt-4 text-[11px] font-bold text-teal-bright">{item.note}</p>
              </article>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
