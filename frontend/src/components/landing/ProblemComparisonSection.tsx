import { AlertTriangle, BookOpen, CheckCircle2, MapPin, Target } from "lucide-react";
import {
  COMPETITOR_ROWS,
  DATA_SOURCES,
  PROBLEM_REALITIES,
  PROBLEM_STATS,
  TARGET_USERS,
  TOP_PROVINCES,
} from "./landingData";

export function ProblemComparisonSection() {
  return (
    <section id="masalah" className="relative z-10 py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div data-anim="section-heading" className="mb-10 text-center">
          <span className="inline-block rounded-full border border-ocean-200/30 bg-ocean-900/75 px-4 py-1 text-xs font-extrabold uppercase tracking-wider text-teal-bright">
            Latar Belakang Masalah
          </span>
          <h2 className="mt-3 text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
            Mengapa TPI Kecil Butuh Koordinasi Lebih Cepat?
          </h2>
          <p className="mx-auto mt-2.5 max-w-2xl text-sm leading-relaxed text-ocean-100/90">
            Volume tangkapan nasional besar berhadapan dengan sifat ikan segar yang cepat rusak.
            Keterlambatan alokasi di dermaga langsung menekan mutu dan posisi tawar nelayan.
          </p>
        </div>

        {/* 3 Verified Stat Cards */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {PROBLEM_STATS.map((stat) => (
            <article
              key={stat.label}
              data-anim="problem-stat"
              className="avisa-glass-card flex flex-col justify-between rounded-2xl p-5 sm:p-6"
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-ocean-200">
                  {stat.label}
                </p>
                <div className="mt-2.5 flex items-baseline gap-2">
                  <span
                    className={`font-display text-3xl font-extrabold tracking-[-0.025em] tabular-nums sm:text-[2.15rem] ${stat.accentClass}`}
                  >
                    {stat.value}
                  </span>
                  {stat.unit && (
                    <span className="text-sm font-semibold text-ocean-100/90">{stat.unit}</span>
                  )}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-ocean-100/90">{stat.detail}</p>
              </div>
              <p className="mt-4 font-mono text-[11px] text-ocean-200/80">Sumber: {stat.source}</p>
            </article>
          ))}
        </div>

        {/* Top 3 Provinces Strip */}
        <div data-anim="problem-card" className="avisa-glass-card mt-5 rounded-2xl p-5 sm:p-6">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="flex items-center gap-2 font-sans text-xs font-extrabold uppercase tracking-wider text-ocean-100">
              <MapPin className="h-4 w-4 text-teal-bright" />
              Tiga Provinsi Kontributor Terbesar (2025)
            </h3>
            <span className="font-mono text-[11px] text-ocean-200/80">
              Data KKP RI [1] · Total nasional 8.067.296 ton
            </span>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            {TOP_PROVINCES.map((prov) => (
              <div key={prov.name} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-bold text-white">{prov.name}</span>
                  <span className="font-mono font-semibold text-teal-bright tabular-nums">
                    {prov.ton}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-ocean-900/75">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-ocean-bright to-teal-bright"
                    style={{ width: `${prov.percentOfTop}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Realities vs Target Users */}
        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div data-anim="problem-card" className="avisa-glass-card rounded-2xl p-5 sm:p-6">
            <h3 className="flex items-center gap-2 font-sans text-xs font-extrabold uppercase tracking-wider text-amber-300">
              <AlertTriangle className="h-4 w-4" />
              Kendala Koordinasi Saat Ini
            </h3>
            <ul className="mt-4 space-y-3 text-xs leading-relaxed text-ocean-50/90 sm:text-sm">
              {PROBLEM_REALITIES.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div data-anim="problem-card" className="avisa-glass-card rounded-2xl p-5 sm:p-6">
            <h3 className="flex items-center gap-2 font-sans text-xs font-extrabold uppercase tracking-wider text-teal-bright">
              <Target className="h-4 w-4" />
              Sasaran Pengguna &amp; Ruang Fokus
            </h3>
            <div className="mt-4 space-y-3">
              {TARGET_USERS.map((item) => (
                <div
                  key={item.role}
                  className="rounded-xl border border-ocean-200/15 bg-ocean-900/50 px-3.5 py-2.5"
                >
                  <p className="text-xs font-bold text-white">{item.role}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-ocean-100/90">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Competitive Positioning Table */}
        <div data-anim="compare-box" className="avisa-glass-card mt-6 overflow-hidden rounded-3xl">
          <div className="border-b border-ocean-200/20 px-5 py-4 sm:px-6">
            <h3 className="text-lg font-extrabold tracking-[-0.02em] text-white sm:text-xl">
              Posisi Avisa Dibanding Solusi Eksisting
            </h3>
            <p className="mt-1 text-xs text-ocean-100/85">
              Avisa melengkapi celah operasional pasca-mendarat di TPI kecil tanpa hub fisik maupun
              ketergantungan modal.
            </p>
          </div>

          {/* Desktop / Tablet Table */}
          <div className="hidden md:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-ocean-200/15 bg-ocean-900/55 text-[11px] font-extrabold uppercase tracking-wider text-ocean-200">
                  <th className="px-6 py-3.5">Solusi</th>
                  <th className="px-6 py-3.5">Fokus Utama</th>
                  <th className="px-6 py-3.5 text-teal-bright">Posisi Avisa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ocean-200/15 text-sm">
                {COMPETITOR_ROWS.map((row) => (
                  <tr key={row.solution} className="transition-colors hover:bg-ocean-800/40">
                    <td className="px-6 py-4 font-bold text-white">
                      {row.solution}
                      {row.source && (
                        <span className="ml-1.5 font-mono text-[11px] font-normal text-ocean-200/80">
                          {row.source}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-xs leading-relaxed text-ocean-100/90 sm:text-sm">
                      {row.focus}
                    </td>
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-200 sm:text-sm">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-bright" />
                        <span>{row.avisaPosition}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards */}
          <div className="divide-y divide-ocean-200/15 md:hidden">
            {COMPETITOR_ROWS.map((row) => (
              <div key={row.solution} className="space-y-1.5 px-5 py-4">
                <p className="text-sm font-extrabold text-white">
                  {row.solution}
                  {row.source && (
                    <span className="ml-1.5 font-mono text-[11px] font-normal text-ocean-200/80">
                      {row.source}
                    </span>
                  )}
                </p>
                <p className="text-xs leading-relaxed text-ocean-100/85">
                  <span className="font-semibold text-ocean-200">Fokus utama:</span> {row.focus}
                </p>
                <p className="flex items-start gap-1.5 text-xs font-semibold text-emerald-200">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-bright" />
                  <span>{row.avisaPosition}</span>
                </p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-ocean-200/15 bg-ocean-900/45 px-5 py-3 text-[11px] text-ocean-200/80 sm:px-6">
            <span className="inline-flex items-center gap-1 font-bold text-ocean-100">
              <BookOpen className="h-3.5 w-3.5 text-teal-bright" />
              Referensi Proposal:
            </span>
            {DATA_SOURCES.map((src) => (
              <span key={src} className="font-mono text-[10px]">
                {src}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
