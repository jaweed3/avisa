import { useEffect, useState } from "react";
import { GuardrailsSection } from "../components/landing/GuardrailsSection";
import { HeroSection } from "../components/landing/HeroSection";
import { LandingHeader } from "../components/landing/LandingHeader";
import { LandingFooter, OceanBubbles } from "../components/landing/OceanDecor";
import { PillarsSection } from "../components/landing/PillarsSection";
import { RolesSection } from "../components/landing/RolesSection";
import { ScopeFooterSection } from "../components/landing/ScopeFooterSection";
import { SectionDots } from "../components/landing/SectionDots";
import { SimulatorSection } from "../components/landing/SimulatorSection";
import { SECTION_LINKS } from "../components/landing/landingData";
import { useAuthStore } from "../stores/auth.store";

export function LandingPage() {
  const { user, status, bootstrap } = useAuthStore();
  const [activeSection, setActiveSection] = useState("hero");
  const [isOverOcean, setIsOverOcean] = useState(false);

  useEffect(() => {
    if (status === "idle") {
      void bootstrap();
    }
  }, [status, bootstrap]);

  useEffect(() => {
    const revealEls = document.querySelectorAll(".avisa-reveal");
    const revealObs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) entry.target.classList.add("is-visible");
        }
      },
      { threshold: 0.1 },
    );
    revealEls.forEach((el) => revealObs.observe(el));

    const secIds = ["hero", ...SECTION_LINKS.map((s) => s.id)];
    const secObs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActiveSection(entry.target.id);
        }
      },
      { threshold: 0.38 },
    );
    secIds.forEach((id) => {
      const node = document.getElementById(id);
      if (node) secObs.observe(node);
    });

    return () => {
      revealObs.disconnect();
      secObs.disconnect();
    };
  }, []);

  useEffect(() => {
    const updateHeaderTheme = () => {
      const oceanEdge = document.getElementById("hero-ocean-edge");
      setIsOverOcean(
        oceanEdge ? oceanEdge.getBoundingClientRect().top <= 64 : window.scrollY > 560,
      );
    };
    updateHeaderTheme();
    window.addEventListener("scroll", updateHeaderTheme, { passive: true });
    window.addEventListener("resize", updateHeaderTheme);
    return () => {
      window.removeEventListener("scroll", updateHeaderTheme);
      window.removeEventListener("resize", updateHeaderTheme);
    };
  }, []);

  const isAuthenticated = Boolean(user);
  const primaryCtaTo = user ? (user.role === "mitra" ? "/mitra" : "/dashboard") : "/login";
  const primaryCtaLabel = user
    ? user.role === "mitra"
      ? "Portal Mitra"
      : "Papan Operasi"
    : "Masuk";

  return (
    <div className="min-h-screen overflow-x-clip bg-ocean-900 text-ocean-50 selection:bg-teal-bright selection:text-ocean-900">
      <LandingHeader
        activeSection={activeSection}
        isOverOcean={isOverOcean}
        primaryCtaTo={primaryCtaTo}
        primaryCtaLabel={primaryCtaLabel}
      />
      <SectionDots activeSection={activeSection} />
      <HeroSection
        isAuthenticated={isAuthenticated}
        primaryCtaTo={primaryCtaTo}
        primaryCtaLabel={primaryCtaLabel}
      />

      <main className="avisa-ocean-main relative overflow-hidden">
        <OceanBubbles />
        <GuardrailsSection />
        <PillarsSection />
        <SimulatorSection primaryCtaTo={primaryCtaTo} />
        <RolesSection />
        <ScopeFooterSection
          isAuthenticated={isAuthenticated}
          primaryCtaTo={primaryCtaTo}
          primaryCtaLabel={primaryCtaLabel}
        />
      </main>

      <LandingFooter />
    </div>
  );
}
