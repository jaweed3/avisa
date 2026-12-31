import { useRef, useState } from "react";
import { gsap, useGSAP } from "../../lib/gsap";
import { GUARDRAILS, type GuardrailItem } from "./landingData";

export function GuardrailsSection() {
  const [activeGuardrail, setActiveGuardrail] = useState<GuardrailItem["id"]>("gate");
  const cardRef = useRef<HTMLDivElement>(null);
  const currentGuardrail = GUARDRAILS.find((g) => g.id === activeGuardrail) ?? GUARDRAILS[1];

  useGSAP(
    () => {
      if (!cardRef.current) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      gsap.fromTo(
        cardRef.current,
        { y: 10, opacity: 0.25 },
        { y: 0, opacity: 1, duration: 0.35, ease: "power2.out" },
      );
    },
    { dependencies: [activeGuardrail] },
  );

  return (
    <section id="guardrail" className="relative z-10 py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div data-anim="section-heading" className="mb-10 text-center">
          <span className="inline-block rounded-full border border-ocean-200/30 bg-ocean-900/75 px-4 py-1 text-xs font-extrabold uppercase tracking-wider text-teal-bright">
            Kenapa Bukan Sekadar Chatbot?
          </span>
          <h2 className="mt-3 text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
            Tiga Lapis Guardrail di Balik Layar Server
          </h2>
          <p className="mx-auto mt-2.5 max-w-2xl text-sm text-ocean-100/90">
            Board web menampilkan state nyata, Approval Gate, dan jejak keputusan agent. Chat hanya
            pintu masuk—aturan bisnis tetap dijaga kode server.
          </p>
        </div>

        <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-4">
            {GUARDRAILS.map((item) => {
              const active = item.id === activeGuardrail;
              return (
                <button
                  key={item.id}
                  data-anim="guardrail-item"
                  type="button"
                  onClick={() => setActiveGuardrail(item.id)}
                  className={`flex w-full items-center gap-3.5 rounded-2xl border p-4 text-left transition-colors ${
                    active
                      ? "border-teal-bright bg-ocean-bright/35 shadow-[0_0_0_3px_rgba(22,184,179,0.22)]"
                      : "border-ocean-200/20 bg-ocean-800/70 hover:border-ocean-200/50 hover:bg-ocean-600/55"
                  }`}
                >
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-display text-sm font-extrabold tabular-nums ${
                      active ? "bg-lagoon-teal text-white" : "bg-ocean-900 text-ocean-200"
                    }`}
                  >
                    {item.step}
                  </span>
                  <div>
                    <p className="text-sm font-extrabold text-white">{item.title}</p>
                    <p className="mt-0.5 text-xs text-ocean-100/85">{item.shortLabel}</p>
                  </div>
                </button>
              );
            })}
          </div>

          <div data-anim="guardrail-media" className="lg:col-span-4">
            <div className="overflow-hidden rounded-3xl border-2 border-ocean-200/30 bg-ocean-800 shadow-2xl">
              <img
                src="/assets/images/spot-approval-gate.jpg"
                alt="Ilustrasi perisai Approval Gate dan timer kesegaran"
                className="h-64 w-full object-cover sm:h-72"
              />
            </div>
          </div>

          <div data-anim="guardrail-card" className="lg:col-span-4">
            <div
              ref={cardRef}
              className="relative overflow-hidden rounded-3xl border border-teal-bright/35 bg-gradient-to-br from-lagoon-teal to-[#076e78] p-6 shadow-2xl"
            >
              <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-white/10" />
              <span className="inline-block rounded-full bg-white/20 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
                {currentGuardrail.badgeText}
              </span>
              <h3 className="mt-3 text-xl font-extrabold leading-snug tracking-[-0.02em] text-white">
                {currentGuardrail.title}
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-teal-50">
                {currentGuardrail.summary}
              </p>
              <div className="mt-5 rounded-xl border border-white/20 bg-ocean-900/55 px-3.5 py-2.5 font-mono text-[11px] leading-relaxed text-ocean-50">
                {currentGuardrail.serverRule}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
