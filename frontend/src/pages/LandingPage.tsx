import { useEffect, useRef, useState } from "react";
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
import { gsap, useGSAP } from "../lib/gsap";
import { useAuthStore } from "../stores/auth.store";

export function LandingPage() {
  const { user, status, bootstrap } = useAuthStore();
  const pageRef = useRef<HTMLDivElement>(null);
  const [activeSection, setActiveSection] = useState("hero");
  const [isOverOcean, setIsOverOcean] = useState(false);

  useEffect(() => {
    if (status === "idle") {
      void bootstrap();
    }
  }, [status, bootstrap]);

  useEffect(() => {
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
    return () => secObs.disconnect();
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

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: no-preference)", () => {
        // 2px reading progress bar along bottom edge of fixed header
        gsap.to("[data-scroll-progress]", {
          scaleX: 1,
          ease: "none",
          scrollTrigger: {
            trigger: pageRef.current,
            start: "top top",
            end: "bottom bottom",
            scrub: 0.15,
          },
        });

        // Shared section headings
        gsap.utils.toArray<HTMLElement>('[data-anim="section-heading"]').forEach((heading) => {
          gsap.from(heading, {
            y: 22,
            opacity: 0,
            duration: 0.65,
            ease: "power3.out",
            scrollTrigger: { trigger: heading, start: "top 86%", once: true },
          });
        });

        // Guardrails 3-column choreography
        gsap.from('[data-anim="guardrail-item"]', {
          x: -24,
          opacity: 0,
          duration: 0.6,
          stagger: 0.1,
          ease: "power2.out",
          scrollTrigger: { trigger: "#guardrail", start: "top 78%", once: true },
        });
        gsap.from('[data-anim="guardrail-media"]', {
          scale: 0.94,
          opacity: 0,
          duration: 0.65,
          ease: "power2.out",
          scrollTrigger: { trigger: "#guardrail", start: "top 78%", once: true },
        });
        gsap.from('[data-anim="guardrail-card"]', {
          x: 24,
          opacity: 0,
          duration: 0.65,
          ease: "power2.out",
          scrollTrigger: { trigger: "#guardrail", start: "top 78%", once: true },
        });

        // 4 Pillars staggered reveal
        gsap.from('[data-anim="pillar-card"]', {
          y: 28,
          opacity: 0,
          duration: 0.65,
          stagger: 0.12,
          ease: "power3.out",
          clearProps: "transform",
          scrollTrigger: { trigger: "#alur", start: "top 78%", once: true },
        });

        // Interactive simulator reveal
        gsap.from('[data-anim="sim-box"]', {
          y: 26,
          scale: 0.97,
          opacity: 0,
          duration: 0.7,
          ease: "power3.out",
          scrollTrigger: { trigger: "#simulator", start: "top 82%", once: true },
        });

        // Role cards slide gently from opposite sides
        gsap.from('[data-anim="role-left"]', {
          x: -22,
          opacity: 0,
          duration: 0.65,
          ease: "power2.out",
          clearProps: "transform",
          scrollTrigger: { trigger: "#peran", start: "top 80%", once: true },
        });
        gsap.from('[data-anim="role-right"]', {
          x: 22,
          opacity: 0,
          duration: 0.65,
          ease: "power2.out",
          clearProps: "transform",
          scrollTrigger: { trigger: "#peran", start: "top 80%", once: true },
        });

        // Scope cards stagger + closing CTA lift
        gsap.from('[data-anim="scope-card"]', {
          y: 24,
          opacity: 0,
          duration: 0.6,
          stagger: 0.1,
          ease: "power2.out",
          scrollTrigger: { trigger: "#cakupan", start: "top 82%", once: true },
        });
        gsap.from('[data-anim="closing-cta"]', {
          y: 24,
          opacity: 0,
          duration: 0.68,
          ease: "power3.out",
          scrollTrigger: { trigger: '[data-anim="closing-cta"]', start: "top 88%", once: true },
        });
      });
    },
    { scope: pageRef },
  );

  const isAuthenticated = Boolean(user);
  const primaryCtaTo = user ? (user.role === "mitra" ? "/mitra" : "/dashboard") : "/login";
  const primaryCtaLabel = user
    ? user.role === "mitra"
      ? "Portal Mitra"
      : "Papan Operasi"
    : "Masuk";

  return (
    <div
      ref={pageRef}
      className="min-h-screen overflow-x-clip bg-ocean-900 text-ocean-50 selection:bg-teal-bright selection:text-ocean-900"
    >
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
