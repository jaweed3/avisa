import { Clock, Fish, MessageSquareWarning, Scale, Thermometer, TrendingDown } from "lucide-react";
import {
  PROBLEM_REALITIES,
  PROBLEM_STATS,
  type ProblemReality,
  type ProblemStat,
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

export function ProblemComparisonSection() {
  return (
    <section id="masalah" className="relative z-10 py-14 lg:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div data-anim="section-heading" className="mb-7 text-center">
          <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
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
      </div>
    </section>
  );
}
