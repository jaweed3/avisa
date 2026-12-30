import { SECTION_LINKS } from "./landingData";

interface SectionDotsProps {
  activeSection: string;
}

export function SectionDots({ activeSection }: SectionDotsProps) {
  return (
    <nav
      className="fixed right-5 top-1/2 z-30 hidden -translate-y-1/2 flex-col gap-3 rounded-full border border-ocean-200/25 bg-ocean-900/60 px-2.5 py-3.5 shadow-lg backdrop-blur-md xl:flex"
      aria-label="Navigasi cepat layar"
    >
      {[{ id: "hero", label: "Beranda" }, ...SECTION_LINKS].map((item) => (
        <a
          key={item.id}
          href={`#${item.id}`}
          title={item.label}
          aria-label={item.label}
          className={`h-2.5 w-2.5 rounded-full transition ${
            activeSection === item.id
              ? "scale-125 bg-teal-bright shadow-[0_0_0_4px_rgba(22,184,179,0.28)]"
              : "bg-ocean-100/55 hover:bg-white"
          }`}
        />
      ))}
    </nav>
  );
}
