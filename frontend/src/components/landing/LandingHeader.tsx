import { ArrowRight, Menu, X } from "lucide-react";
import { useState } from "react";
import { useLocation } from "react-router";
import { BrandLogo } from "../ui/BrandLogo";
import { WaterTransitionLink, WaterTransitionNavLink } from "../ui/WaterTransitionLink";
import { PUBLIC_NAV_LINKS } from "./landingData";

interface LandingHeaderProps {
  isOverOcean: boolean;
  primaryCtaTo: string;
  primaryCtaLabel: string;
}

export function LandingHeader({ isOverOcean, primaryCtaTo, primaryCtaLabel }: LandingHeaderProps) {
  const { pathname } = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogoClick = () => {
    setMobileMenuOpen(false);
    if (pathname === "/") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 h-16 border-b backdrop-blur-md transition-colors duration-300 ${
        isOverOcean
          ? "border-ocean-200/15 bg-ocean-900/55 shadow-lg shadow-black/15"
          : "border-white/45 bg-ocean-50/45"
      }`}
    >
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <WaterTransitionLink
          to="/"
          enableFlood
          onClick={handleLogoClick}
          className="group shrink-0"
        >
          <BrandLogo
            variant={isOverOcean ? "white" : "primary"}
            size="md"
            subtitle="TPI Allocation Agent"
          />
        </WaterTransitionLink>

        <nav
          className={`hidden items-center gap-1 rounded-full border p-1 shadow-sm backdrop-blur-sm transition-colors md:flex ${
            isOverOcean ? "border-ocean-200/20 bg-ocean-800/55" : "border-ocean-200/65 bg-white/60"
          }`}
          aria-label="Navigasi utama"
        >
          {PUBLIC_NAV_LINKS.map((item) => (
            <WaterTransitionNavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              enableFlood
              onClick={() => {
                if (pathname === item.to) {
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }
              }}
              className={({ isActive }) =>
                `rounded-full px-4 py-1.5 text-xs font-bold transition ${
                  isActive
                    ? isOverOcean
                      ? "bg-lagoon-teal text-white"
                      : "bg-ocean-600 text-white"
                    : isOverOcean
                      ? "text-ocean-100 hover:bg-white/10 hover:text-white"
                      : "text-ocean-600 hover:bg-ocean-100/70"
                }`
              }
            >
              {item.label}
            </WaterTransitionNavLink>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <WaterTransitionLink
            to={primaryCtaTo}
            className="inline-flex items-center gap-1.5 rounded-full bg-lagoon-teal px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-teal-bright hover:text-ocean-900"
          >
            <span>{primaryCtaLabel}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </WaterTransitionLink>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className={`rounded-lg p-2 transition md:hidden ${
              isOverOcean ? "text-white hover:bg-white/10" : "text-ocean-600 hover:bg-ocean-100/80"
            }`}
            aria-label="Buka menu navigasi"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div
          className={`border-t px-4 py-3 shadow-lg backdrop-blur-md md:hidden ${
            isOverOcean
              ? "border-ocean-200/15 bg-ocean-900/90"
              : "border-ocean-200/60 bg-ocean-50/95"
          }`}
        >
          <nav className="grid grid-cols-3 gap-2" aria-label="Navigasi seluler">
            {PUBLIC_NAV_LINKS.map((item) => (
              <WaterTransitionNavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                enableFlood
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (pathname === item.to) {
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }
                }}
                className={({ isActive }) =>
                  `rounded-xl border px-3 py-2 text-center text-xs font-bold transition ${
                    isActive
                      ? isOverOcean
                        ? "border-teal-bright bg-lagoon-teal text-white"
                        : "border-ocean-600 bg-ocean-600 text-white"
                      : isOverOcean
                        ? "border-ocean-200/20 bg-ocean-800/75 text-ocean-50"
                        : "border-ocean-200 bg-white/85 text-ocean-600"
                  }`
                }
              >
                {item.label}
              </WaterTransitionNavLink>
            ))}
          </nav>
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
