import {
  Eye,
  Globe,
  PackageCheck,
  ReceiptText,
  Smartphone,
  TrendingDown,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { ROLE_TABS, type RoleTab } from "./landingData";

const BENEFIT_ICONS: Record<string, LucideIcon> = {
  browser: Globe,
  freshness: TrendingDown,
  ledger: ReceiptText,
  "no-install": Smartphone,
  capacity: PackageCheck,
  transparent: Eye,
};

export function RoleBenefitsSection() {
  const [activeTabId, setActiveTabId] = useState<RoleTab["id"]>("pelelang");
  const activeTab = ROLE_TABS.find((t) => t.id === activeTabId) ?? ROLE_TABS[0];
  if (!activeTab) return null;

  return (
    <section id="peran" className="relative z-10 py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div data-anim="section-heading" className="mb-8 text-center">
          <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
            Praktis untuk TPI dan Mitra Pembeli
          </h2>
        </div>

        {/* 2-Tab Interactive Switcher */}
        <div data-anim="role-panel" className="flex flex-col items-center gap-6">
          <div
            role="tablist"
            aria-label="Pilih peran pengguna"
            className="inline-flex rounded-full border border-ocean-200/25 bg-ocean-900/75 p-1"
          >
            {ROLE_TABS.map((tab) => {
              const selected = tab.id === activeTabId;
              return (
                <button
                  key={tab.id}
                  id={`tab-${tab.id}`}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  aria-controls={`panel-${tab.id}`}
                  onClick={() => setActiveTabId(tab.id)}
                  className={`rounded-full px-5 py-2 text-xs font-extrabold transition-colors sm:text-sm ${
                    selected ? "bg-lagoon-teal text-white" : "text-ocean-100/85 hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div
            id={`panel-${activeTab.id}`}
            role="tabpanel"
            aria-labelledby={`tab-${activeTab.id}`}
            key={activeTab.id}
            className="avisa-pose-swap grid w-full grid-cols-1 gap-5 md:grid-cols-3"
          >
            {activeTab.items.map((item) => {
              const Icon = BENEFIT_ICONS[item.id] ?? Globe;
              return (
                <article key={item.id} className="avisa-glass-card rounded-3xl p-6 sm:p-7">
                  <Icon className="h-7 w-7 text-teal-bright" strokeWidth={1.8} />
                  <h3 className="mt-4 text-lg font-extrabold tracking-[-0.015em] text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ocean-100/90">{item.benefit}</p>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
