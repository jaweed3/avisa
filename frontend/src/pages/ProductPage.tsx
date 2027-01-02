import { useRef } from "react";
import { HowToUseSection } from "../components/landing/HowToUseSection";
import { OceanBubbles } from "../components/landing/OceanDecor";
import { PillarsSection } from "../components/landing/PillarsSection";
import { PublicPageHero } from "../components/landing/PublicPageHero";
import { PublicPageShell } from "../components/landing/PublicPageShell";
import { ScopeFooterSection } from "../components/landing/ScopeFooterSection";
import { PRODUCT_ANCHOR_LINKS } from "../components/landing/landingData";
import { gsap, useGSAP } from "../lib/gsap";

export function ProductPage() {
  const mainRef = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.fromTo(
          '[data-anim="pillar-card"]',
          { y: 28, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.65,
            stagger: 0.12,
            ease: "power3.out",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: "#alur", start: "top 82%", once: true },
          },
        );
        gsap.fromTo(
          '[data-anim="impact-card"]',
          { y: 22, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.58,
            stagger: 0.09,
            ease: "power2.out",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: "#dampak", start: "top 85%", once: true },
          },
        );
        gsap.fromTo(
          '[data-anim="scope-card"]',
          { y: 24, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.6,
            stagger: 0.1,
            ease: "power2.out",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: "#cakupan", start: "top 88%", once: true },
          },
        );
        gsap.fromTo(
          '[data-anim="closing-cta"]',
          { y: 24, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.68,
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
            title="Satu Alur Terkendali dari Dermaga hingga Deal Terkunci"
            subtitle="Pelajari empat pilar alur sistem Avisa, panduan cara pakai aplikasi langkah demi langkah, indikator dampak, serta cakupan yang didukung."
            anchors={PRODUCT_ANCHOR_LINKS}
          />
          <main
            ref={mainRef}
            id="hero-ocean-edge"
            className="avisa-ocean-main relative flex-1 overflow-hidden"
          >
            <OceanBubbles />
            <PillarsSection />
            <HowToUseSection
              isAuthenticated={isAuthenticated}
              primaryCtaTo={primaryCtaTo}
              primaryCtaLabel={primaryCtaLabel}
            />
            <ScopeFooterSection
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
