import { ArrowRight, ChevronDown, MessageSquareText, Rocket } from "lucide-react";
import { useState } from "react";
import { WaterTransitionLink } from "../ui/WaterTransitionLink";
import { SeabedHorizonEdge } from "./OceanDecor";
import { FAQ_CATEGORIES, FAQ_ITEMS, type FaqCategory } from "./landingData";

interface FaqSectionProps {
  isAuthenticated: boolean;
  primaryCtaTo: string;
  primaryCtaLabel: string;
}

export function FaqSection({ isAuthenticated, primaryCtaTo, primaryCtaLabel }: FaqSectionProps) {
  const [activeCategory, setActiveCategory] = useState<FaqCategory>("semua");
  const [openId, setOpenId] = useState<string>(FAQ_ITEMS[0]?.id ?? "");

  const filteredItems =
    activeCategory === "semua"
      ? FAQ_ITEMS
      : FAQ_ITEMS.filter((item) => item.category === activeCategory);

  const toggleItem = (id: string) => {
    setOpenId((prev) => (prev === id ? "" : id));
  };

  return (
    <section className="relative z-10 pb-28 pt-12 sm:pt-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left: Interactive FAQ Box */}
          <div
            data-anim="faq-card"
            className="avisa-glass-card rounded-3xl p-5 sm:p-7 lg:col-span-8"
          >
            <div className="space-y-4 border-b border-ocean-200/20 pb-5">
              <div>
                <h2 className="text-xl font-extrabold tracking-[-0.02em] text-white sm:text-2xl">
                  Pertanyaan yang Sering Diajukan
                </h2>
                <p className="mt-1 text-xs text-ocean-100/85">
                  Klik pertanyaan untuk membuka penjelasan lengkapnya.
                </p>
              </div>

              <div className="flex flex-wrap gap-2" role="group" aria-label="Filter kategori FAQ">
                {FAQ_CATEGORIES.map((cat) => {
                  const active = cat.id === activeCategory;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setActiveCategory(cat.id)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                        active
                          ? "bg-lagoon-teal text-white"
                          : "border border-ocean-200/25 bg-ocean-900/55 text-ocean-100 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-4 divide-y divide-ocean-200/15">
              {filteredItems.map((item) => {
                const isOpen = openId === item.id;
                const panelId = `faq-panel-${item.id}`;
                const triggerId = `faq-trigger-${item.id}`;
                return (
                  <div key={item.id} className="py-1.5">
                    <button
                      id={triggerId}
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => toggleItem(item.id)}
                      className="flex w-full items-start justify-between gap-4 rounded-xl px-2 py-3 text-left transition-colors hover:bg-white/5"
                    >
                      <div className="min-w-0">
                        <span className="font-sans text-[10px] font-extrabold uppercase tracking-wider text-teal-bright">
                          {item.categoryLabel}
                        </span>
                        <p className="mt-0.5 text-sm font-extrabold leading-snug text-white sm:text-[15px]">
                          {item.question}
                        </p>
                      </div>
                      <ChevronDown
                        className={`mt-1 h-5 w-5 shrink-0 text-ocean-200 transition-transform duration-200 ${
                          isOpen ? "rotate-180 text-teal-bright" : ""
                        }`}
                      />
                    </button>

                    <div
                      id={panelId}
                      role="region"
                      aria-labelledby={triggerId}
                      className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                        isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                      }`}
                    >
                      <div className="overflow-hidden">
                        <p className="px-2 pb-4 pt-0.5 text-xs leading-relaxed text-ocean-100/90 sm:text-sm">
                          {item.answer}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Contact Status Box + Call to Action Box */}
          <div className="space-y-5 lg:sticky lg:top-24 lg:col-span-4">
            <aside
              data-anim="faq-side-card"
              className="avisa-glass-card rounded-3xl p-6"
              aria-label="Status kontak sistem"
            >
              <div className="flex items-center justify-between gap-2">
                <MessageSquareText className="h-7 w-7 text-sky-300" strokeWidth={1.75} />
                <span className="rounded-full border border-amber-300/35 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-amber-200">
                  Belum Tersedia
                </span>
              </div>
              <h3 className="mt-3.5 text-lg font-extrabold tracking-[-0.015em] text-white">
                Kontak Sistem Belum Dibuka
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-ocean-100/90 sm:text-sm">
                Saluran kontak resmi untuk dukungan maupun kemitraan Avisa belum tersedia saat ini.
                Sambil menunggu, Anda dapat menelusuri penjelasan fitur di halaman Produk atau
                bertanya cepat melalui pemandu interaktif Avisa di pojok kanan bawah layar.
              </p>
              <WaterTransitionLink
                to="/produk"
                enableFlood
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-extrabold text-teal-bright transition-colors hover:text-white"
              >
                <span>Buka panduan lengkap di Produk</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </WaterTransitionLink>
            </aside>

            <aside
              data-anim="faq-side-card"
              className="relative overflow-hidden rounded-3xl border border-teal-bright/40 bg-gradient-to-br from-lagoon-teal to-[#076e78] p-6 shadow-2xl"
              aria-label="Ajakan mulai menggunakan Avisa"
            >
              <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-white/10" />
              <Rocket className="relative h-7 w-7 text-white" strokeWidth={1.8} />
              <h3 className="relative mt-3.5 text-xl font-extrabold leading-snug tracking-[-0.02em] text-white">
                Saatnya Rapikan Alokasi Tangkapan Pagi Anda
              </h3>
              <p className="relative mt-2 text-xs leading-relaxed text-teal-50/95 sm:text-sm">
                Jangan biarkan jatah ikan segar tercecer di chat yang menumpuk. Yuk mulai jelajahi
                Avisa sekarang sebagai Pelelang TPI atau Mitra Pembeli dan rasakan alur dari catat
                batch, Approval Gate, hingga deal terkunci bebas bentrok.
              </p>
              <WaterTransitionLink
                to={primaryCtaTo}
                className="relative mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-3 text-xs font-extrabold text-ocean-800 shadow-md transition-colors hover:bg-ocean-50 sm:text-sm"
              >
                <span>{isAuthenticated ? `Buka ${primaryCtaLabel}` : "Mulai Gunakan Avisa"}</span>
                <ArrowRight className="h-4 w-4" />
              </WaterTransitionLink>
              <p className="relative mt-3 text-center text-[11px] font-medium text-teal-50/90">
                Langsung lewat browser · Tanpa instalasi · Mode demo sintetis
              </p>
            </aside>
          </div>
        </div>
      </div>

      <SeabedHorizonEdge />
    </section>
  );
}
