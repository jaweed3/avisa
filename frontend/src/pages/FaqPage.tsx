import { useRef } from "react";
import { FaqSection } from "../components/landing/FaqSection";
import { OceanBubbles } from "../components/landing/OceanDecor";
import { PublicPageHero } from "../components/landing/PublicPageHero";
import { PublicPageShell } from "../components/landing/PublicPageShell";
import { gsap, useGSAP } from "../lib/gsap";

export function FaqPage() {
  const mainRef = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.fromTo(
          '[data-anim="faq-card"]',
          { y: 20, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.6,
            ease: "power2.out",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: '[data-anim="faq-card"]', start: "top 90%", once: true },
          },
        );
        gsap.fromTo(
          '[data-anim="faq-side-card"]',
          { y: 22, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.6,
            stagger: 0.1,
            ease: "power2.out",
            clearProps: "transform,opacity",
            scrollTrigger: {
              trigger: '[data-anim="faq-side-card"]',
              start: "top 90%",
              once: true,
            },
          },
        );
      });
    },
    { scope: mainRef },
  );

  return (
    <PublicPageShell fallbackOceanThreshold={280}>
      {({ isAuthenticated, primaryCtaTo, primaryCtaLabel }) => (
        <>
          <PublicPageHero
            title="Pertanyaan Umum & Mulai Memakai Avisa"
            subtitle="Jawaban cepat tentang alur kerja, keamanan Approval Gate, batasan cakupan, status kontak sistem, dan cara mulai mencoba mode demo."
          />
          <main
            ref={mainRef}
            id="hero-ocean-edge"
            className="avisa-ocean-main relative flex-1 overflow-hidden"
          >
            <OceanBubbles compact />
            <FaqSection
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
