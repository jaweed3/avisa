import { Clock, Scale, UserX } from "lucide-react";
import { FIELD_PROBLEMS, type FieldProblem } from "./landingData";

const PROBLEM_ICONS: Record<FieldProblem["id"], typeof Clock> = {
  slow: Clock,
  cancel: UserX,
  price: Scale,
};

export function ProblemSection() {
  return (
    <section id="masalah" className="relative z-10 py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div data-anim="section-heading" className="mb-10 text-center">
          <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
            Kenapa Alokasi Manual Sering Rugi?
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {FIELD_PROBLEMS.map((item) => {
            const Icon = PROBLEM_ICONS[item.id];
            return (
              <article
                key={item.id}
                data-anim="problem-card"
                className="avisa-glass-card rounded-3xl p-6 sm:p-7"
              >
                <Icon className="h-7 w-7 text-amber-300" strokeWidth={1.8} />
                <h3 className="mt-4 text-lg font-extrabold tracking-[-0.015em] text-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-ocean-100/90">{item.impact}</p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
