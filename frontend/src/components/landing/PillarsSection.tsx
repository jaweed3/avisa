import { Check } from "lucide-react";
import { LOOP_PILLARS } from "./landingData";

export function PillarsSection() {
  return (
    <section id="alur" className="relative z-10 py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div data-anim="section-heading" className="mb-10 text-center">
          <span className="inline-block rounded-full border border-ocean-200/30 bg-ocean-900/75 px-4 py-1 text-xs font-extrabold uppercase tracking-wider text-ocean-100">
            Loop Operasional Terkunci
          </span>
          <h2 className="mt-3 text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
            Empat Pilar Alur Avisa di Dermaga
          </h2>
          <p className="mx-auto mt-2.5 max-w-2xl text-sm leading-relaxed text-ocean-100/90">
            Setiap tangkapan melewati empat tahap terukur dari pencatatan hingga adaptasi stok
            sebelum mutu turun.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {LOOP_PILLARS.map((pillar) => (
            <article
              key={pillar.code}
              data-anim="pillar-card"
              className="avisa-glass-card grid grid-cols-1 overflow-hidden rounded-2xl sm:grid-cols-12"
            >
              <div className="min-h-[180px] overflow-hidden bg-ocean-800 sm:col-span-5">
                <img
                  src={pillar.image}
                  alt={pillar.imageAlt}
                  className="h-full w-full object-cover transition duration-500 hover:scale-105"
                />
              </div>
              <div className="flex flex-col justify-between p-5 sm:col-span-7">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-ocean-bright px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-white">
                    {pillar.num} · {pillar.code}
                  </span>
                  <h3 className="mt-2.5 text-base font-extrabold text-white">{pillar.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-ocean-100/90">
                    {pillar.description}
                  </p>
                  <ul className="mt-3 space-y-1.5">
                    {pillar.bullets.map((bullet) => (
                      <li key={bullet} className="flex items-start gap-2 text-xs text-ocean-50/90">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-bright" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <p className={`mt-4 text-[11px] font-bold ${pillar.accentClass}`}>
                  {pillar.highlight}
                </p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
