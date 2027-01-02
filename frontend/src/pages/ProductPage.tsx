import { useRef } from "react";
import { GuardrailsSection } from "../components/landing/GuardrailsSection";
import { HowToUseSection } from "../components/landing/HowToUseSection";
import { OceanBubbles } from "../components/landing/OceanDecor";
import { PillarsSection } from "../components/landing/PillarsSection";
import { ProductAboutSection } from "../components/landing/ProductAboutSection";
import { PublicPageHero } from "../components/landing/PublicPageHero";
import { PublicPageShell } from "../components/landing/PublicPageShell";
import { RolesSection } from "../components/landing/RolesSection";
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
          '[data-anim="about-card"]',
          { y: 20, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.6,
            ease: "power2.out",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: "#tentang", start: "top 88%", once: true },
          },
        );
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
          '[data-anim="guardrail-item"]',
          { x: -24, opacity: 0 },
          {
            x: 0,
            opacity: 1,
            duration: 0.55,
            stagger: 0.1,
            ease: "power2.out",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: "#guardrail", start: "top 84%", once: true },
          },
        );
        gsap.fromTo(
          '[data-anim="guardrail-media"]',
          { scale: 0.94, opacity: 0 },
          {
            scale: 1,
            opacity: 1,
            duration: 0.6,
            ease: "power2.out",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: "#guardrail", start: "top 84%", once: true },
          },
        );
        gsap.fromTo(
          '[data-anim="guardrail-card"]',
          { x: 24, opacity: 0 },
          {
            x: 0,
            opacity: 1,
            duration: 0.6,
            ease: "power2.out",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: "#guardrail", start: "top 84%", once: true },
          },
        );
        gsap.fromTo(
          '[data-anim="ai-human-row"]',
          { y: 16, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.5,
            stagger: 0.08,
            ease: "power2.out",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: '[data-anim="ai-human-row"]', start: "top 88%", once: true },
          },
        );
        gsap.fromTo(
          '[data-anim="role-left"]',
          { x: -22, opacity: 0 },
          {
            x: 0,
            opacity: 1,
            duration: 0.65,
            ease: "power2.out",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: "#fitur", start: "top 84%", once: true },
          },
        );
        gsap.fromTo(
          '[data-anim="role-right"]',
          { x: 22, opacity: 0 },
          {
            x: 0,
            opacity: 1,
            duration: 0.65,
            ease: "power2.out",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: "#fitur", start: "top 84%", once: true },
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
            subtitle="Pelajari gambaran aplikasi Avisa, empat pilar alur sistem, fitur pelelang dan mitra, pengaman server, serta cara memakai aplikasi langkah demi langkah."
            anchors={PRODUCT_ANCHOR_LINKS}
          />
          <main
            ref={mainRef}
            id="hero-ocean-edge"
            className="avisa-ocean-main relative flex-1 overflow-hidden"
          >
            <OceanBubbles />
            <ProductAboutSection />
            <PillarsSection />
            <GuardrailsSection />
            <RolesSection />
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
