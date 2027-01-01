import {
  Anchor,
  Clock,
  Fish,
  MessageSquareWarning,
  Scale,
  Store,
  Thermometer,
  TrendingDown,
  Users,
} from "lucide-react";
import {
  PROBLEM_REALITIES,
  PROBLEM_STATS,
  TARGET_USERS,
  type ProblemReality,
  type ProblemStat,
  type TargetChip,
} from "./landingData";

const REALITY_ICONS: Record<ProblemReality["id"], typeof MessageSquareWarning> = {
  chat: MessageSquareWarning,
  price: Scale,
  cancel: Clock,
};

const STAT_ICONS: Record<ProblemStat["id"], typeof Fish> = {
  volume: Fish,
  temp: Thermometer,
  loss: TrendingDown,
};

const TARGET_ICONS: Record<TargetChip["id"], typeof Users> = {
  tpi: Users,
  mitra: Store,
  scope: Anchor,
};

export function ProblemComparisonSection() {
  return (
    <section id="masalah" className="relative z-10 py-14 lg:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div data-anim="section-heading" className="mb-6 text-center">
          <span className="inline-block rounded-full border border-ocean-200/30 bg-ocean-900/75 px-4 py-1 text-xs font-extrabold uppercase tracking-wider text-teal-bright">
            Kenapa Avisa Ada
          </span>
          <h2 className="mt-3 text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
            Ikan Segar Tidak Menunggu Koordinasi yang Lambat
          </h2>
          <p className="mx-auto mt-2 max-w-2xl text-sm leading-relaxed text-ocean-100/90">
            Bantu TPI membagi tangkapan lebih cepat, transparan, dan tetap di bawah kendali
            pelelang.
          </p>
        </div>

        {/* 3-Column Compact Row: Visual | Masalah Harian | Data Kunci Vertikal */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-12 lg:items-stretch">
          {/* Left: Visual Illustration */}
          <div
            data-anim="problem-card"
            className="avisa-glass-card relative h-[280px] overflow-hidden rounded-3xl md:h-[340px] lg:col-span-4 lg:h-[372px]"
          >
            <img
              src="/assets/images/poster-avisa-4x5.jpg"
              alt="Ilustrasi ikan pelagis segar dan boks pendingin di dermaga TPI"
              className="h-full w-full object-cover object-[center_72%]"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ocean-900/95 via-ocean-900/55 to-transparent p-5 pt-14">
              <p className="font-display text-base font-extrabold leading-snug text-white">
                Dari dermaga ke mitra sebelum mutu turun.
              </p>
              <p className="mt-1 text-xs text-ocean-100/90">
                Setiap jam setelah bongkar menentukan kualitas dan harga jual.
              </p>
            </div>
          </div>

          {/* Center: 3 Practical Daily Problems */}
          <div
            data-anim="problem-card"
            className="avisa-glass-card flex flex-col rounded-3xl p-5 sm:p-6 md:order-3 md:col-span-2 lg:order-none lg:col-span-4 lg:h-[372px]"
          >
            <h3 className="font-sans text-xs font-extrabold uppercase tracking-wider text-amber-300">
              Masalah yang Dibereskan
            </h3>
            <ul className="mt-3 flex flex-1 flex-col justify-evenly gap-3">
              {PROBLEM_REALITIES.map((item) => {
                const Icon = REALITY_ICONS[item.id];
                return (
                  <li key={item.id} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-300/25 bg-amber-400/10 text-amber-300">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-extrabold text-white">{item.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-ocean-100/90">
                        {item.desc}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Right: 3 Key Figures Stacked Vertically */}
          <div
            data-anim="problem-card"
            className="avisa-glass-card flex flex-col rounded-3xl p-5 sm:p-6 lg:col-span-4 lg:h-[372px]"
          >
            <h3 className="font-sans text-xs font-extrabold uppercase tracking-wider text-teal-bright">
              Fakta Kunci di Lapangan
            </h3>
            <ul className="mt-2 flex flex-1 flex-col justify-between divide-y divide-ocean-200/15">
              {PROBLEM_STATS.map((stat) => {
                const Icon = STAT_ICONS[stat.id];
                return (
                  <li
                    key={stat.id}
                    data-anim="problem-stat"
                    className="flex items-start gap-3 py-3 first:pt-2 last:pb-0"
                  >
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-ocean-900/70 text-teal-bright">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                        <span
                          className={`font-display text-2xl font-extrabold leading-none tracking-[-0.02em] tabular-nums ${stat.accentClass}`}
                        >
                          {stat.value}
                          {stat.unit && (
                            <span className="ml-1 font-sans text-xs font-semibold text-ocean-100/90">
                              {stat.unit}
                            </span>
                          )}
                        </span>
                        <span className="font-sans text-[10px] font-medium text-ocean-200/80">
                          {stat.source}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-bold text-white">{stat.label}</p>
                      <p className="mt-0.5 text-[11px] leading-snug text-ocean-100/85">
                        {stat.detail}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {/* Bottom Strip: Target Audience Chips */}
        <div
          data-anim="problem-card"
          className="mt-4 flex flex-col items-start gap-3 rounded-2xl border border-ocean-200/20 bg-ocean-900/60 px-5 py-3 lg:flex-row lg:items-center lg:justify-between"
        >
          <span className="shrink-0 font-sans text-[11px] font-extrabold uppercase tracking-wider text-ocean-200">
            Cocok untuk
          </span>
          <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
            {TARGET_USERS.map((item) => {
              const Icon = TARGET_ICONS[item.id];
              return (
                <div
                  key={item.id}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-teal-bright/25 bg-ocean-800/80 px-3 py-1.5 text-xs"
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 text-teal-bright" />
                  <span className="font-bold text-white">{item.label}</span>
                  <span className="hidden text-ocean-200/80 xl:inline">· {item.hint}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
