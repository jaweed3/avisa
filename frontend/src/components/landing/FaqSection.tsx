import { Anchor, ArrowRight, Bot, ChevronDown, Search, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { gsap, useGSAP } from "../../lib/gsap";
import { WaterTransitionLink } from "../ui/WaterTransitionLink";
import { SeabedHorizonEdge } from "./OceanDecor";
import { FAQ_ITEMS, type FaqCategory } from "./landingData";

interface FaqSectionProps {
  isAuthenticated: boolean;
  primaryCtaTo: string;
  primaryCtaLabel: string;
}

type CategoryFilter = "all" | FaqCategory;

const CATEGORY_TABS: ReadonlyArray<{ id: CategoryFilter; label: string }> = [
  { id: "all", label: "Semua" },
  { id: "umum", label: "Umum" },
  { id: "keamanan", label: "Alur & Keamanan" },
];

export function FaqSection({ isAuthenticated, primaryCtaTo, primaryCtaLabel }: FaqSectionProps) {
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string>(FAQ_ITEMS[0]?.id ?? "");
  const listRef = useRef<HTMLDivElement>(null);

  const counts = useMemo(
    () => ({
      all: FAQ_ITEMS.length,
      umum: FAQ_ITEMS.filter((item) => item.category === "umum").length,
      keamanan: FAQ_ITEMS.filter((item) => item.category === "keamanan").length,
    }),
    [],
  );

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FAQ_ITEMS.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q) ||
        item.categoryLabel.toLowerCase().includes(q)
      );
    });
  }, [category, query]);

  useGSAP(
    () => {
      if (!listRef.current) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      gsap.fromTo(
        listRef.current.querySelectorAll("[data-faq-row]"),
        { y: 10, opacity: 0.25 },
        {
          y: 0,
          opacity: 1,
          duration: 0.34,
          stagger: 0.035,
          ease: "power2.out",
          clearProps: "transform,opacity",
        },
      );
    },
    { dependencies: [category] },
  );

  const handleCategoryChange = (next: CategoryFilter) => {
    setCategory(next);
    const firstMatch = FAQ_ITEMS.find((item) => next === "all" || item.category === next);
    if (firstMatch) {
      setOpenId(firstMatch.id);
    }
  };

  const toggleItem = (id: string) => {
    setOpenId((prev) => (prev === id ? "" : id));
  };

  const openCompanionWithQuery = () => {
    window.dispatchEvent(
      new CustomEvent("avisa:open-companion", {
        detail: { question: query.trim() },
      }),
    );
  };

  return (
    <section className="relative z-10 pb-36 pt-12 sm:pt-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
          {/* Left: Interactive FAQ Box (calm static container — no jitter on hover) */}
          <div data-anim="faq-card" className="lg:col-span-8">
            <div className="rounded-3xl border border-ocean-200/25 bg-gradient-to-b from-[#0e4d86]/74 via-[#073461]/86 to-[#052347]/92 p-5 shadow-[0_22px_50px_-18px_rgba(2,16,36,0.78)] backdrop-blur-md sm:p-7">
              <div className="border-b border-ocean-200/20 pb-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <h2 className="text-xl font-extrabold tracking-[-0.02em] text-white sm:text-2xl">
                      Pertanyaan yang Sering Diajukan
                    </h2>
                    <p className="mt-1 text-xs text-ocean-100/85">
                      Cari topik tertentu atau pilih kategori untuk membuka penjelasan lengkapnya.
                    </p>
                  </div>
                  <span className="text-xs font-bold text-ocean-200/80 tabular-nums">
                    {filteredItems.length} dari {FAQ_ITEMS.length} topik
                  </span>
                </div>

                {/* Search + Category Filter Controls */}
                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="relative flex-1 sm:max-w-xs">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ocean-200/75" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Cari kata kunci (mis. Approval Gate, timbang)..."
                      aria-label="Cari pertanyaan FAQ"
                      className="w-full rounded-full border border-ocean-200/25 bg-ocean-900/65 py-2 pl-10 pr-9 text-xs text-white placeholder:text-ocean-200/60 focus:border-teal-bright focus:outline-none focus:ring-2 focus:ring-teal-bright/30"
                    />
                    {query && (
                      <button
                        type="button"
                        onClick={() => setQuery("")}
                        aria-label="Hapus pencarian"
                        className="absolute right-2.5 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-ocean-200/80 transition-colors hover:bg-white/10 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div
                    role="tablist"
                    aria-label="Filter kategori FAQ"
                    className="inline-flex flex-wrap gap-1.5"
                  >
                    {CATEGORY_TABS.map((tab) => {
                      const isActive = category === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          onClick={() => handleCategoryChange(tab.id)}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${
                            isActive
                              ? "border-teal-bright/55 bg-teal-bright/18 text-teal-100"
                              : "border-ocean-200/20 bg-ocean-900/55 text-ocean-100/80 hover:border-ocean-200/45 hover:text-white"
                          }`}
                        >
                          <span>{tab.label}</span>
                          <span className="text-[10px] opacity-80 tabular-nums">
                            {counts[tab.id]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Accordion List */}
              {filteredItems.length > 0 ? (
                <div ref={listRef} className="mt-3 space-y-2">
                  {filteredItems.map((item, idx) => {
                    const isOpen = openId === item.id;
                    const panelId = `faq-panel-${item.id}`;
                    const triggerId = `faq-trigger-${item.id}`;
                    const num = String(idx + 1).padStart(2, "0");

                    return (
                      <div
                        key={item.id}
                        data-faq-row
                        className={`rounded-2xl border transition-colors ${
                          isOpen
                            ? "border-teal-bright/45 bg-ocean-900/65"
                            : "border-transparent border-b-ocean-200/12 bg-transparent hover:bg-white/[0.04]"
                        }`}
                      >
                        <button
                          id={triggerId}
                          type="button"
                          aria-expanded={isOpen}
                          aria-controls={panelId}
                          onClick={() => toggleItem(item.id)}
                          className="flex w-full cursor-pointer items-center justify-between gap-4 px-3.5 py-3.5 text-left sm:px-4"
                        >
                          <div className="flex min-w-0 items-start gap-3">
                            <span
                              className={`mt-0.5 text-xs font-extrabold tabular-nums ${
                                isOpen ? "text-teal-bright" : "text-ocean-200/55"
                              }`}
                            >
                              {num}
                            </span>
                            <div className="min-w-0">
                              <span className="font-sans text-[10px] font-extrabold uppercase tracking-wider text-teal-bright">
                                {item.categoryLabel}
                              </span>
                              <p className="mt-0.5 text-sm font-extrabold leading-snug text-white sm:text-[15px]">
                                {item.question}
                              </p>
                            </div>
                          </div>
                          <ChevronDown
                            className={`h-5 w-5 shrink-0 text-ocean-200 transition-transform duration-200 ${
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
                            <div className="pb-4 pl-10 pr-4 pt-0.5 sm:pl-11">
                              <p className="border-l-2 border-teal-bright/50 pl-3.5 text-xs leading-relaxed text-ocean-100/90 sm:text-sm">
                                {item.answer}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-6 rounded-2xl border border-ocean-200/20 bg-ocean-900/55 p-6 text-center">
                  <p className="text-sm font-extrabold text-white">
                    Belum menemukan jawaban untuk &ldquo;{query.trim()}&rdquo;
                  </p>
                  <p className="mt-1 text-xs text-ocean-100/80">
                    Coba kata kunci lain atau tanyakan langsung ke maskot pemandu Avisa di pojok
                    kanan bawah.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setQuery("");
                        setCategory("all");
                      }}
                      className="rounded-full border border-ocean-200/30 bg-ocean-800/75 px-4 py-1.5 text-xs font-bold text-ocean-50 transition-colors hover:border-teal-bright hover:text-white"
                    >
                      Reset Filter
                    </button>
                    <button
                      type="button"
                      onClick={openCompanionWithQuery}
                      className="inline-flex items-center gap-1.5 rounded-full bg-teal-bright px-4 py-1.5 text-xs font-extrabold text-ocean-900 transition hover:brightness-110"
                    >
                      <Bot className="h-3.5 w-3.5" />
                      <span>Tanya Avisa</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Single Focused Sticky CTA Card (stays cleanly above bottom-right mascot) */}
          <div className="lg:sticky lg:top-24 lg:col-span-4">
            <div data-anim="faq-side-card">
              <aside
                className="relative overflow-hidden rounded-3xl border border-teal-bright/40 bg-gradient-to-br from-lagoon-teal to-[#076e78] p-6 shadow-2xl"
                aria-label="Ajakan mulai menggunakan Avisa"
              >
                <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-white/10" />
                <Anchor className="relative h-7 w-7 text-white" strokeWidth={1.75} />
                <h3 className="relative mt-3.5 text-xl font-extrabold leading-snug tracking-[-0.02em] text-white">
                  Saatnya Rapikan Alokasi Tangkapan Pagi
                </h3>
                <p className="relative mt-2 text-xs leading-relaxed text-teal-50/95 sm:text-sm">
                  Jalankan pencatatan batch, Approval Gate, negosiasi terkendali, hingga kunci deal
                  bebas bentrok sebagai Pelelang TPI atau Mitra Pembeli.
                </p>

                <WaterTransitionLink
                  to={primaryCtaTo}
                  className="relative mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-3 text-xs font-extrabold text-ocean-800 shadow-md transition-colors hover:bg-ocean-50 sm:text-sm"
                >
                  <span>{isAuthenticated ? `Buka ${primaryCtaLabel}` : "Mulai"}</span>
                  <ArrowRight className="h-4 w-4" />
                </WaterTransitionLink>

                <div className="relative mt-4 flex items-center justify-center border-t border-white/15 pt-3.5">
                  <WaterTransitionLink
                    to="/produk"
                    enableFlood
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-50 transition-colors hover:text-white"
                  >
                    <span>Lihat pratinjau fitur di Produk</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </WaterTransitionLink>
                </div>

                <p className="relative mt-3 text-center text-[11px] font-medium text-teal-50/85">
                  Langsung lewat browser · Tanpa instalasi · Kendali penuh pelelang
                </p>
              </aside>
            </div>
          </div>
        </div>
      </div>

      <SeabedHorizonEdge />
    </section>
  );
}
