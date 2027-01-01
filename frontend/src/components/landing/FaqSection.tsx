import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { FAQ_ITEMS } from "./landingData";

export function FaqSection() {
  const [openId, setOpenId] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);

  return (
    <section id="faq" className="relative z-10 py-16 sm:py-20">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <div data-anim="section-heading" className="mb-10 text-center">
          <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
            Pertanyaan Umum
          </h2>
        </div>

        <div data-anim="faq-list" className="space-y-3">
          {FAQ_ITEMS.map((item) => {
            const isOpen = openId === item.id;
            return (
              <div key={item.id} className="avisa-glass-card overflow-hidden rounded-2xl">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`faq-panel-${item.id}`}
                  onClick={() => setOpenId(isOpen ? null : item.id)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-white/5 sm:px-6 sm:py-5"
                >
                  <span className="text-sm font-bold text-white sm:text-base">{item.question}</span>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 text-teal-bright transition-transform duration-200 ${
                      isOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {isOpen && (
                  <div
                    id={`faq-panel-${item.id}`}
                    className="border-t border-ocean-200/15 px-5 py-4 text-sm leading-relaxed text-ocean-100/90 sm:px-6"
                  >
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
