import { CheckCircle2 } from "lucide-react";
import { POSITION_ROWS } from "./landingData";

export function PositionMatrixSection() {
  return (
    <section id="posisi" className="relative z-10 py-16 sm:py-20">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <div data-anim="section-heading" className="mb-10 text-center">
          <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
            Fokus di Titik Paling Kritis TPI
          </h2>
        </div>

        <div data-anim="matrix-box" className="avisa-glass-card overflow-hidden rounded-3xl">
          {/* Desktop / Tablet Table */}
          <div className="hidden md:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-ocean-200/15 bg-ocean-900/55 text-xs font-extrabold uppercase tracking-wider text-ocean-200">
                  <th className="px-6 py-4">Kategori</th>
                  <th className="px-6 py-4">Pendekatan Umum</th>
                  <th className="px-6 py-4 text-teal-bright">Posisi Avisa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ocean-200/15 text-sm">
                {POSITION_ROWS.map((row) => (
                  <tr key={row.category} className="transition-colors hover:bg-ocean-800/35">
                    <td className="px-6 py-4 font-bold text-white">{row.category}</td>
                    <td className="px-6 py-4 text-ocean-100/85">{row.commonApproach}</td>
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center gap-2 font-semibold text-emerald-200">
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
            {POSITION_ROWS.map((row) => (
              <div key={row.category} className="space-y-1.5 px-5 py-4">
                <p className="text-sm font-extrabold text-white">{row.category}</p>
                <p className="text-xs text-ocean-100/85">{row.commonApproach}</p>
                <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-bright" />
                  <span>{row.avisaPosition}</span>
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
