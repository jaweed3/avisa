import { ArrowRight, Menu, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { SECTION_LINKS } from "./landingData";

interface LandingHeaderProps {
  activeSection: string;
  isOverOcean: boolean;
  primaryCtaTo: string;
  primaryCtaLabel: string;
}

export function LandingHeader({
  activeSection,
  isOverOcean,
  primaryCtaTo,
  primaryCtaLabel,
}: LandingHeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 h-16 border-b backdrop-blur-md transition-colors duration-300 ${
        isOverOcean
          ? "border-ocean-200/15 bg-ocean-900/55 shadow-lg shadow-black/15"
          : "border-white/45 bg-ocean-50/45"
      }`}
    >
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <a href="#hero" className="group flex shrink-0 items-center gap-2.5">
          <img
            src="/assets/brand/favicon.svg"
            alt="Logo Avisa"
            className="h-9 w-9 rounded-xl shadow-sm transition group-hover:scale-105"
          />
          <div>
            <span
              className={`block text-lg font-black leading-none tracking-tight transition-colors ${
                isOverOcean ? "text-white" : "text-ocean-600"
              }`}
            >
              AVISA
            </span>
            <span
              className={`block text-[10px] font-bold uppercase tracking-wide transition-colors ${
                isOverOcean ? "text-teal-bright" : "text-lagoon-teal"
              }`}
            >
              TPI Allocation Agent
            </span>
          </div>
        </a>

        <nav
          className={`hidden items-center gap-1 rounded-full border p-1 shadow-sm backdrop-blur-sm transition-colors md:flex ${
            isOverOcean ? "border-ocean-200/20 bg-ocean-800/55" : "border-ocean-200/65 bg-white/60"
          }`}
          aria-label="Navigasi landing page"
        >
          {SECTION_LINKS.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                activeSection === item.id
                  ? isOverOcean
                    ? "bg-lagoon-teal text-white"
                    : "bg-ocean-600 text-white"
                  : isOverOcean
                    ? "text-ocean-100 hover:bg-white/10 hover:text-white"
                    : "text-ocean-600 hover:bg-ocean-100/70"
              }`}
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <a
            href="#simulator"
            className={`hidden items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition lg:inline-flex ${
              isOverOcean
                ? "border-ocean-200/25 bg-white/10 text-white hover:bg-white/20"
                : "border-ocean-200/70 bg-white/65 text-ocean-600 hover:bg-white/90"
            }`}
          >
            <ShieldCheck
              className={`h-3.5 w-3.5 ${isOverOcean ? "text-teal-bright" : "text-lagoon-teal"}`}
            />
            Uji Simulasi
          </a>
          <Link
            to={primaryCtaTo}
            className="inline-flex items-center gap-1.5 rounded-full bg-lagoon-teal px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-teal-bright hover:text-ocean-900"
          >
            <span>{primaryCtaLabel}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className={`rounded-lg p-2 transition md:hidden ${
              isOverOcean ? "text-white hover:bg-white/10" : "text-ocean-600 hover:bg-ocean-100/80"
            }`}
            aria-label="Buka menu navigasi"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div
          className={`border-t px-4 py-3 shadow-lg backdrop-blur-md md:hidden ${
            isOverOcean
              ? "border-ocean-200/15 bg-ocean-900/85"
              : "border-ocean-200/60 bg-ocean-50/90"
          }`}
        >
          <div className="grid grid-cols-2 gap-2">
            {SECTION_LINKS.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={() => setMobileMenuOpen(false)}
                className={`rounded-xl border px-3 py-2 text-center text-xs font-bold transition ${
                  isOverOcean
                    ? "border-ocean-200/20 bg-ocean-800/75 text-ocean-50"
                    : "border-ocean-200 bg-white/85 text-ocean-600"
                }`}
              >
                {item.label}
              </a>
            ))}
          </div>
        </div>
      )}

      {/* 2px scroll progress indicator driven by GSAP ScrollTrigger */}
      <div
        data-scroll-progress
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left scale-x-0 bg-gradient-to-r from-ocean-bright via-lagoon-teal to-teal-bright"
      />
    </header>
  );
}
