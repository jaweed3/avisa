import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router";
import { gsap, useGSAP } from "../../lib/gsap";
import { LandingHeader } from "./LandingHeader";
import { LandingFooter } from "./OceanDecor";
import { usePublicAuthCta, type PublicAuthCta } from "./usePublicAuthCta";

interface PublicPageShellProps {
  children: ReactNode | ((auth: PublicAuthCta) => ReactNode);
  fallbackOceanThreshold?: number;
}

export function PublicPageShell({ children, fallbackOceanThreshold = 560 }: PublicPageShellProps) {
  const { pathname, hash } = useLocation();
  const pageRef = useRef<HTMLDivElement>(null);
  const auth = usePublicAuthCta();
  const [isOverOcean, setIsOverOcean] = useState(false);

  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: "smooth" });
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);

  useEffect(() => {
    const updateHeaderTheme = () => {
      const oceanEdge = document.getElementById("hero-ocean-edge");
      setIsOverOcean(
        oceanEdge
          ? oceanEdge.getBoundingClientRect().top <= 64
          : window.scrollY > fallbackOceanThreshold,
      );
    };
    updateHeaderTheme();
    window.addEventListener("scroll", updateHeaderTheme, { passive: true });
    window.addEventListener("resize", updateHeaderTheme);
    return () => {
      window.removeEventListener("scroll", updateHeaderTheme);
      window.removeEventListener("resize", updateHeaderTheme);
    };
  }, [pathname, fallbackOceanThreshold]);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: no-preference)", () => {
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

        gsap.utils.toArray<HTMLElement>('[data-anim="section-heading"]').forEach((heading) => {
          gsap.fromTo(
            heading,
            { y: 22, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.65,
              ease: "power3.out",
              clearProps: "transform,opacity",
              scrollTrigger: { trigger: heading, start: "top 88%", once: true },
            },
          );
        });
      });
    },
    { scope: pageRef },
  );

  return (
    <div
      ref={pageRef}
      className="flex min-h-screen flex-col overflow-x-clip bg-ocean-900 text-ocean-50 selection:bg-teal-bright selection:text-ocean-900"
    >
      <LandingHeader
        isOverOcean={isOverOcean}
        primaryCtaTo={auth.primaryCtaTo}
        primaryCtaLabel={auth.primaryCtaLabel}
      />
      <div className="flex flex-1 flex-col">
        {typeof children === "function" ? children(auth) : children}
      </div>
      <LandingFooter />
    </div>
  );
}
