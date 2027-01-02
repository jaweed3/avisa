import { useRef } from "react";
import { HeroSection } from "../components/landing/HeroSection";
import { HomeExploreSection } from "../components/landing/HomeExploreSection";
import { OceanBubbles } from "../components/landing/OceanDecor";
import { PillarsSection } from "../components/landing/PillarsSection";
import { ProblemComparisonSection } from "../components/landing/ProblemComparisonSection";
import { PublicPageShell } from "../components/landing/PublicPageShell";
import { gsap, useGSAP } from "../lib/gsap";

export function LandingPage() {
  const mainRef = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.fromTo(
          '[data-anim="home-explore"]',
          { y: 24, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.62,
            ease: "power3.out",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: '[data-anim="home-explore"]', start: "top 88%", once: true },
          },
        );
      });
    },
    { scope: mainRef },
  );

  return (
    <PublicPageShell>
      {({ isAuthenticated, primaryCtaTo, primaryCtaLabel }) => (
        <>
          <HeroSection
            isAuthenticated={isAuthenticated}
            primaryCtaTo={primaryCtaTo}
            primaryCtaLabel={primaryCtaLabel}
          />
          <main
            ref={mainRef}
            id="hero-ocean-edge"
            className="avisa-ocean-main relative overflow-x-clip"
          >
            <OceanBubbles />
            <ProblemComparisonSection />
            <PillarsSection />
            <HomeExploreSection
              isAuthenticated={isAuthenticated}
              primaryCtaTo={primaryCtaTo}
              primaryCtaLabel={primaryCtaLabel}
            />
          </main>
        </>
      )}
    </PublicPageShell>
  );
}
