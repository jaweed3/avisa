import { useRef } from "react";
import { HowToUseSection } from "../components/landing/HowToUseSection";
import { OceanBubbles } from "../components/landing/OceanDecor";
import { ProductClosingSection } from "../components/landing/ProductClosingSection";
import { ProductFeatureShowcase } from "../components/landing/ProductFeatureShowcase";
import { PublicPageHero } from "../components/landing/PublicPageHero";
import { PublicPageShell } from "../components/landing/PublicPageShell";
import { PRODUCT_ANCHOR_LINKS } from "../components/landing/landingData";
import { gsap, useGSAP } from "../lib/gsap";

export function ProductPage() {
  const mainRef = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.fromTo(
          '[data-anim="readiness-card"]',
          { y: 20, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.56,
            stagger: 0.09,
            ease: "power2.out",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: "#mulai", start: "top 86%", once: true },
          },
        );
        gsap.fromTo(
          '[data-anim="closing-cta"]',
          { y: 24, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.65,
            ease: "power3.out",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: '[data-anim="closing-cta"]', start: "top 90%", once: true },
          },
        );
      });
    },
    { scope: mainRef },
  );

  return (
    <PublicPageShell fallbackOceanThreshold={320}>
      {({ isAuthenticated, primaryCtaTo, primaryCtaLabel }) => (
        <>
          <PublicPageHero
            title="Fitur Utama & Cara Pakai Avisa"
            subtitle="Kenali cara kerja fitur inti Avisa lewat pratinjau singkat, lalu ikuti langkah pemakaian untuk Pelelang TPI maupun Mitra Pembeli."
            anchors={PRODUCT_ANCHOR_LINKS}
          />
          <main
            ref={mainRef}
            id="hero-ocean-edge"
            className="avisa-ocean-main relative flex-1 overflow-x-clip"
          >
            <OceanBubbles />
            <ProductFeatureShowcase />
            <HowToUseSection />
            <ProductClosingSection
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
