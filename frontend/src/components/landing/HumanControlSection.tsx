import { Bot, Calculator, Check, ShieldCheck, UserCheck, WifiOff } from "lucide-react";
import { AI_TASKS, AUCTIONEER_TASKS, TRUST_STATS, type TrustStat } from "./landingData";

const STAT_ICONS: Record<TrustStat["id"], typeof ShieldCheck> = {
  gate: ShieldCheck,
  exact: Calculator,
  backup: WifiOff,
};

export function HumanControlSection() {
  return (
    <section id="kendali" className="relative z-10 py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div data-anim="section-heading" className="mb-10 text-center">
          <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
            Avisa Membantu, Anda yang Memutuskan
          </h2>
        </div>

        {/* 2 Contrast Checklists */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div data-anim="control-card" className="avisa-glass-card rounded-3xl p-6 sm:p-7">
            <div className="flex items-center gap-3">
              <Bot className="h-7 w-7 text-teal-bright" strokeWidth={1.8} />
              <h3 className="text-lg font-extrabold text-white">Tugas Avisa</h3>
            </div>
            <ul className="mt-5 space-y-3">
              {AI_TASKS.map((task) => (
                <li
                  key={task}
                  className="flex items-center gap-3 text-sm font-medium text-ocean-50/95"
                >
                  <Check className="h-4 w-4 shrink-0 text-teal-bright" strokeWidth={2.5} />
                  <span>{task}</span>
                </li>
              ))}
            </ul>
          </div>

          <div data-anim="control-card" className="avisa-glass-card rounded-3xl p-6 sm:p-7">
            <div className="flex items-center gap-3">
              <UserCheck className="h-7 w-7 text-emerald-300" strokeWidth={1.8} />
              <h3 className="text-lg font-extrabold text-white">Keputusan Pelelang</h3>
            </div>
            <ul className="mt-5 space-y-3">
              {AUCTIONEER_TASKS.map((task) => (
                <li
                  key={task}
                  className="flex items-center gap-3 text-sm font-medium text-emerald-50/95"
                >
                  <Check className="h-4 w-4 shrink-0 text-emerald-300" strokeWidth={2.5} />
                  <span>{task}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* 3 Dark Trust Stat Cards */}
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          {TRUST_STATS.map((stat) => {
            const Icon = STAT_ICONS[stat.id];
            return (
              <div
                key={stat.id}
                data-anim="trust-stat"
                className="flex items-start gap-3.5 rounded-2xl border border-ocean-200/20 bg-ocean-900/85 p-5"
              >
                <Icon className="mt-0.5 h-6 w-6 shrink-0 text-teal-bright" strokeWidth={1.85} />
                <div>
                  <p className="font-display text-base font-extrabold text-white tabular-nums">
                    {stat.value}
                  </p>
                  <p className="mt-1 text-xs font-medium text-ocean-100/85">{stat.note}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
