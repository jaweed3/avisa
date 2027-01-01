import { Check, Mic, RefreshCw, Send, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { WORKFLOW_STEPS, type WorkflowStep } from "./landingData";

const STEP_ICONS: Record<WorkflowStep["id"], typeof Mic> = {
  record: Mic,
  plan: SlidersHorizontal,
  send: Send,
  adapt: RefreshCw,
};

export function WorkflowStepperSection() {
  const [activeIndex, setActiveIndex] = useState(0);
  const activeStep = WORKFLOW_STEPS[activeIndex] ?? WORKFLOW_STEPS[0];
  if (!activeStep) return null;
  const ActiveIcon = STEP_ICONS[activeStep.id];

  return (
    <section id="alur" className="relative z-10 py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div data-anim="section-heading" className="mb-10 text-center">
          <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
            Alur Cepat dari Dermaga ke Laporan
          </h2>
        </div>

        {/* 4-Step Interactive Stepper: horizontal on md+, compact vertical on mobile */}
        <div data-anim="stepper-wrap" className="space-y-5">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            {WORKFLOW_STEPS.map((step, idx) => {
              const Icon = STEP_ICONS[step.id];
              const isActive = idx === activeIndex;
              return (
                <button
                  key={step.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setActiveIndex(idx)}
                  className={`flex items-center gap-3 rounded-2xl border px-4 py-3.5 text-left transition-colors md:flex-col md:items-start md:gap-2.5 md:p-4 ${
                    isActive
                      ? "border-teal-bright bg-ocean-bright/40 shadow-[0_0_0_3px_rgba(22,184,179,0.2)]"
                      : "border-ocean-200/20 bg-ocean-800/70 hover:border-ocean-200/50 hover:bg-ocean-700/60"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`font-display text-sm font-extrabold tabular-nums ${
                        isActive ? "text-teal-bright" : "text-ocean-200/80"
                      }`}
                    >
                      {step.num}
                    </span>
                    <Icon
                      className={`h-5 w-5 ${isActive ? "text-white" : "text-ocean-200"}`}
                      strokeWidth={1.85}
                    />
                  </div>
                  <span
                    className={`text-sm font-bold leading-snug ${
                      isActive ? "text-white" : "text-ocean-100/90"
                    }`}
                  >
                    {step.shortTitle}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Active Step Detail Card */}
          <div
            key={activeStep.id}
            className="avisa-glass-card avisa-pose-swap flex flex-col gap-6 rounded-3xl p-6 sm:p-8 md:flex-row md:items-center md:justify-between"
          >
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <ActiveIcon className="h-7 w-7 shrink-0 text-teal-bright" strokeWidth={1.8} />
                <h3 className="text-xl font-extrabold tracking-[-0.02em] text-white sm:text-2xl">
                  {activeStep.title}
                </h3>
              </div>
              <ul className="space-y-2.5">
                {activeStep.points.map((point) => (
                  <li
                    key={point}
                    className="flex items-center gap-2.5 text-sm font-medium text-ocean-50/95"
                  >
                    <Check className="h-4 w-4 shrink-0 text-teal-bright" strokeWidth={2.5} />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2.5 md:max-w-xs md:justify-end">
              {activeStep.chips?.map((chip) => (
                <span
                  key={chip}
                  className="rounded-full border border-teal-bright/35 bg-ocean-900/75 px-4 py-1.5 text-xs font-bold text-ocean-50 tabular-nums"
                >
                  {chip}
                </span>
              ))}
              {activeStep.comparisonChips && (
                <div className="flex flex-wrap items-center gap-2">
                  {activeStep.comparisonChips.map((chip, i) => (
                    <div key={chip.label} className="flex items-center gap-2">
                      {i === 1 && (
                        <span className="text-xs font-bold uppercase text-ocean-200/80">vs</span>
                      )}
                      <span
                        className={`rounded-full border px-4 py-1.5 text-xs font-bold ${
                          chip.tone === "accent"
                            ? "border-teal-bright/50 bg-lagoon-teal/30 text-teal-50"
                            : "border-ocean-200/30 bg-ocean-900/75 text-ocean-100"
                        }`}
                      >
                        {chip.label}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
