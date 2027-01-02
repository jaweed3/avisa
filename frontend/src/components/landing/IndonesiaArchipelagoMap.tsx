import { Compass, ExternalLink, MapPin } from "lucide-react";
import { useRef } from "react";
import { gsap, useGSAP } from "../../lib/gsap";
import {
  HOTSPOT_COORDS,
  HOTSPOT_PROVINCE_PATHS,
  INDONESIA_ISLAND_GROUPS,
  INDONESIA_MAP_VIEWBOX,
  MARITIME_ROUTE_ARCS,
  type HotspotRegionId,
} from "./indonesiaMapPaths";
import { ARCHIPELAGO_HOTSPOTS, CITATIONS, type ArchipelagoHotspot } from "./landingData";

interface IndonesiaArchipelagoMapProps {
  activeRegion: HotspotRegionId;
  onSelectRegion: (region: HotspotRegionId) => void;
}

const ACCENT_STYLE: Record<
  ArchipelagoHotspot["accent"],
  {
    pinHex: string;
    ringHex: string;
    fillHex: string;
    badge: string;
    metricText: string;
  }
> = {
  teal: {
    pinHex: "#16B8B3",
    ringHex: "#5EEAD4",
    fillHex: "rgba(22, 184, 179, 0.72)",
    badge: "border-teal-bright/45 bg-teal-bright/15 text-teal-200",
    metricText: "text-teal-bright",
  },
  amber: {
    pinHex: "#FBBF24",
    ringHex: "#FDE68A",
    fillHex: "rgba(251, 191, 36, 0.72)",
    badge: "border-amber-300/45 bg-amber-400/15 text-amber-200",
    metricText: "text-amber-300",
  },
  sky: {
    pinHex: "#38BDF8",
    ringHex: "#BAE6FD",
    fillHex: "rgba(56, 189, 248, 0.72)",
    badge: "border-sky-300/45 bg-sky-400/15 text-sky-200",
    metricText: "text-sky-300",
  },
  emerald: {
    pinHex: "#57B956",
    ringHex: "#A7F3D0",
    fillHex: "rgba(87, 185, 86, 0.72)",
    badge: "border-emerald-300/45 bg-emerald-400/15 text-emerald-200",
    metricText: "text-emerald-300",
  },
};

export function IndonesiaArchipelagoMap({
  activeRegion,
  onSelectRegion,
}: IndonesiaArchipelagoMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const activeHotspot: ArchipelagoHotspot =
    ARCHIPELAGO_HOTSPOTS.find((item) => item.id === activeRegion) ?? ARCHIPELAGO_HOTSPOTS[0]!;
  const activeAccent = ACCENT_STYLE[activeHotspot.accent];
  const nationalCitation = CITATIONS.kkp2025;

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.fromTo(
          "[data-map-island]",
          { opacity: 0, scale: 0.985, transformOrigin: "50% 50%" },
          {
            opacity: 1,
            scale: 1,
            duration: 0.72,
            stagger: 0.06,
            ease: "power2.out",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: mapContainerRef.current, start: "top 82%", once: true },
          },
        );

        gsap.fromTo(
          "[data-map-arc]",
          { drawSVG: "0%" },
          {
            drawSVG: "100%",
            duration: 1.05,
            stagger: 0.14,
            ease: "power2.inOut",
            scrollTrigger: { trigger: mapContainerRef.current, start: "top 78%", once: true },
          },
        );

        gsap.fromTo(
          "[data-map-pin]",
          { scale: 0.4, opacity: 0, transformOrigin: "center" },
          {
            scale: 1,
            opacity: 1,
            duration: 0.52,
            stagger: 0.09,
            ease: "back.out(1.7)",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: mapContainerRef.current, start: "top 78%", once: true },
          },
        );
      });
    },
    { scope: mapContainerRef },
  );

  return (
    <div
      ref={mapContainerRef}
      className="relative overflow-hidden rounded-3xl border border-ocean-200/25 bg-gradient-to-b from-[#0b4b84]/85 via-[#073665]/92 to-[#042144]/95 shadow-[0_24px_54px_-18px_rgba(2,16,36,0.78)] backdrop-blur-md"
    >
      {/* Top Nautical Telemetry Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ocean-200/15 bg-ocean-900/35 px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-teal-bright/35 bg-teal-bright/15 text-teal-bright">
            <Compass className="h-4 w-4" strokeWidth={2} />
          </span>
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-teal-bright">
              Peta Pendaratan &amp; Distribusi Nusantara
            </p>
            <p className="text-[11px] text-ocean-100/80">
              Pilih titik wilayah untuk melihat fakta lapangan, tantangan TPI, dan rujukan aslinya.
            </p>
          </div>
        </div>

        {/* National Anchor Metric + Direct Clickable KKP Citation */}
        <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-ocean-200/20 bg-ocean-900/60 px-3.5 py-2">
          <div className="flex items-baseline gap-1.5">
            <span className="font-display text-lg font-extrabold leading-none tracking-[-0.02em] text-teal-bright tabular-nums sm:text-xl">
              8,07 juta
            </span>
            <span className="text-[11px] font-semibold text-ocean-100/90">ton tangkap 2025</span>
          </div>
          <span className="hidden h-4 w-px bg-ocean-200/20 sm:inline-block" aria-hidden="true" />
          <a
            href={nationalCitation.url}
            target="_blank"
            rel="noopener noreferrer"
            title={nationalCitation.fullTitle}
            className="inline-flex items-center gap-1 rounded-full border border-teal-bright/45 bg-teal-bright/15 px-2.5 py-1 text-[11px] font-bold text-teal-100 transition-colors hover:border-teal-bright hover:bg-teal-bright hover:text-ocean-900"
          >
            <span>{nationalCitation.label}</span>
            <ExternalLink className="h-3 w-3 shrink-0" />
          </a>
        </div>
      </div>

      {/* Main Interactive Indonesia SVG Canvas */}
      <div className="relative px-2 pb-2 pt-3 sm:px-5 sm:pt-4">
        <div className="relative mx-auto w-full max-w-5xl">
          <svg
            viewBox={INDONESIA_MAP_VIEWBOX}
            className="h-auto w-full select-none overflow-visible"
            role="img"
            aria-label="Peta Kepulauan Indonesia menampilkan sebaran titik tangkap TPI dan studi lapangan Avisa"
          >
            <defs>
              <radialGradient id="avisaNusantaraGlow" cx="46%" cy="56%" r="54%">
                <stop offset="0%" stopColor="#16B8B3" stopOpacity="0.22" />
                <stop offset="55%" stopColor="#1674B8" stopOpacity="0.08" />
                <stop offset="100%" stopColor="#041A36" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="avisaIslandSurface" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#1E7BA6" stopOpacity="0.92" />
                <stop offset="55%" stopColor="#116787" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#0C5473" stopOpacity="0.92" />
              </linearGradient>
              <filter id="avisaPinGlow" x="-60%" y="-60%" width="220%" height="220%">
                <feGaussianBlur stdDeviation="3.2" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Ambient Bathymetry Glow */}
            <ellipse cx="485" cy="205" rx="460" ry="168" fill="url(#avisaNusantaraGlow)" />

            {/* Subtle Nautical Gridlines & Equator (0° Khatulistiwa) */}
            <g stroke="#B9E2F5" strokeOpacity="0.1" strokeWidth="0.8">
              <line x1="24" y1="76" x2="976" y2="76" strokeDasharray="3 7" />
              <line x1="24" y1="212" x2="976" y2="212" strokeDasharray="3 7" />
              <line x1="24" y1="286" x2="976" y2="286" strokeDasharray="3 7" />
              <line x1="210" y1="18" x2="210" y2="368" strokeDasharray="3 7" />
              <line x1="440" y1="18" x2="440" y2="368" strokeDasharray="3 7" />
              <line x1="670" y1="18" x2="670" y2="368" strokeDasharray="3 7" />
              <line x1="870" y1="18" x2="870" y2="368" strokeDasharray="3 7" />
            </g>
            <g>
              <line
                x1="24"
                y1="143.5"
                x2="976"
                y2="143.5"
                stroke="#5EEAD4"
                strokeOpacity="0.22"
                strokeWidth="1"
                strokeDasharray="6 6"
              />
              <text
                x="968"
                y="138"
                textAnchor="end"
                fill="#B9E2F5"
                fillOpacity="0.48"
                fontSize="9.5"
                fontWeight="600"
                className="font-sans tabular-nums"
              >
                0° KHATULISTIWA
              </text>
            </g>

            {/* Archipelago Landmasses (7 Island Groups) */}
            <g>
              {INDONESIA_ISLAND_GROUPS.map((island) => (
                <path
                  key={island.id}
                  data-map-island
                  d={island.d}
                  fill="url(#avisaIslandSurface)"
                  stroke="#7ED4F0"
                  strokeOpacity="0.42"
                  strokeWidth="0.85"
                  strokeLinejoin="round"
                />
              ))}
            </g>

            {/* Highlighted Active Province Silhouette */}
            <path
              d={HOTSPOT_PROVINCE_PATHS[activeRegion]}
              fill={activeAccent.fillHex}
              stroke={activeAccent.ringHex}
              strokeWidth="1.5"
              strokeLinejoin="round"
              className="transition-colors duration-300"
            />

            {/* Animated Maritime Distribution Arcs */}
            <g fill="none">
              {MARITIME_ROUTE_ARCS.map((arc) => {
                const isConnected = arc.from === activeRegion || arc.to === activeRegion;
                return (
                  <g key={arc.id}>
                    <path
                      data-map-arc
                      d={arc.d}
                      stroke={isConnected ? activeAccent.pinHex : "#55A6D6"}
                      strokeOpacity={isConnected ? 0.85 : 0.3}
                      strokeWidth={isConnected ? 2.1 : 1.2}
                      strokeLinecap="round"
                    />
                    {isConnected && (
                      <path
                        d={arc.d}
                        stroke="#E2F3FC"
                        strokeOpacity="0.9"
                        strokeWidth="1.4"
                        strokeDasharray="4 12"
                        strokeLinecap="round"
                        className="avisa-map-arc-flow"
                      />
                    )}
                  </g>
                );
              })}
            </g>

            {/* Subtle Regional Island Watermarks for Orientation */}
            <g
              fill="#B9E2F5"
              fillOpacity="0.34"
              fontSize="9.5"
              fontWeight="700"
              letterSpacing="0.14em"
              className="pointer-events-none hidden font-sans uppercase sm:block"
            >
              <text x="88" y="122">
                SUMATRA
              </text>
              <text x="415" y="72">
                KALIMANTAN
              </text>
              <text x="588" y="106">
                SULAWESI
              </text>
              <text x="720" y="164">
                MALUKU
              </text>
              <text x="882" y="176">
                PAPUA
              </text>
            </g>

            {/* Interactive Regional Hotspot Pins */}
            {ARCHIPELAGO_HOTSPOTS.map((spot) => {
              const coord = HOTSPOT_COORDS[spot.id];
              const isActive = spot.id === activeRegion;
              const style = ACCENT_STYLE[spot.accent];
              const labelX = coord.x + spot.labelOffset.dx;
              const labelY = coord.y + spot.labelOffset.dy;

              return (
                <g key={spot.id} transform={`translate(${coord.x}, ${coord.y})`}>
                  <g data-map-pin>
                    {/* Pulsing Sonar Ring on Active Pin */}
                    {isActive && (
                      <circle
                        cx="0"
                        cy="0"
                        r="11"
                        fill="none"
                        stroke={style.ringHex}
                        strokeWidth="1.8"
                        className="avisa-radar-ping"
                      />
                    )}

                    {/* Pointer Stem + Floating Desktop Label */}
                    <g className="pointer-events-none hidden md:block">
                      <line
                        x1="0"
                        y1="0"
                        x2={spot.labelOffset.dx * 0.72}
                        y2={spot.labelOffset.dy * 0.72}
                        stroke={isActive ? style.ringHex : "#B9E2F5"}
                        strokeOpacity={isActive ? 0.9 : 0.45}
                        strokeWidth={isActive ? 1.3 : 0.9}
                      />
                      <text
                        x={spot.labelOffset.dx}
                        y={spot.labelOffset.dy}
                        textAnchor={spot.labelOffset.anchor}
                        fill={isActive ? "#FFFFFF" : "#CBE7F7"}
                        fontSize={isActive ? "12" : "11"}
                        fontWeight={isActive ? "800" : "600"}
                        className="font-sans"
                      >
                        {spot.shortLabel}
                      </text>
                      <text
                        x={spot.labelOffset.dx}
                        y={spot.labelOffset.dy + 13}
                        textAnchor={spot.labelOffset.anchor}
                        fill={isActive ? style.ringHex : "#8BC9E8"}
                        fillOpacity={isActive ? 1 : 0.75}
                        fontSize="9.5"
                        fontWeight="700"
                        className="font-sans tabular-nums"
                      >
                        {spot.id === "lampung"
                          ? "4,3 °C · 0,24%"
                          : spot.id === "jateng"
                            ? "657 rb ton"
                            : spot.id === "jatim"
                              ? "548 rb ton"
                              : "545 rb ton"}
                      </text>
                    </g>

                    {/* Clickable Hit Target */}
                    <g
                      role="button"
                      tabIndex={0}
                      aria-label={`Lihat fakta wilayah ${spot.regionName}: ${spot.metric}`}
                      aria-pressed={isActive}
                      onClick={() => onSelectRegion(spot.id)}
                      onMouseEnter={() => onSelectRegion(spot.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectRegion(spot.id);
                        }
                      }}
                      className="cursor-pointer focus:outline-none"
                    >
                      <circle cx="0" cy="0" r="17" fill="transparent" />
                      <circle
                        cx="0"
                        cy="0"
                        r={isActive ? 8.5 : 6.2}
                        fill={style.pinHex}
                        stroke="#041A36"
                        strokeWidth="2.2"
                        filter={isActive ? "url(#avisaPinGlow)" : undefined}
                      />
                      <circle
                        cx="0"
                        cy="0"
                        r={isActive ? 3.2 : 2.3}
                        fill="#FFFFFF"
                        fillOpacity="0.95"
                      />
                    </g>

                    {/* Keep lint aware of label coordinates via invisible metadata */}
                    <title>{`${spot.regionName} (${Math.round(labelX)}, ${Math.round(labelY)})`}</title>
                  </g>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Region Selector Pills (Tap-Friendly on Mobile + Fast Switch on Desktop) */}
        <div
          className="mt-2 flex flex-wrap items-center justify-center gap-2 px-2 pb-3"
          role="tablist"
          aria-label="Pilih wilayah perikanan di peta Indonesia"
        >
          {ARCHIPELAGO_HOTSPOTS.map((spot) => {
            const isActive = spot.id === activeRegion;
            const style = ACCENT_STYLE[spot.accent];
            return (
              <button
                key={spot.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelectRegion(spot.id)}
                className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                  isActive
                    ? `${style.badge} shadow-sm`
                    : "border-ocean-200/20 bg-ocean-900/55 text-ocean-100/85 hover:border-ocean-200/45 hover:text-white"
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: style.pinHex }}
                  aria-hidden="true"
                />
                <span>{spot.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Docked Active Region Inspector Bar (Zero Overlap With Islands) */}
      <div className="border-t border-ocean-200/15 bg-ocean-900/65 px-4 py-4 sm:px-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${activeAccent.badge}`}
              >
                <MapPin className="h-3 w-3 shrink-0" />
                <span>{activeHotspot.regionName}</span>
              </span>
              <span className="text-[11px] font-semibold text-ocean-200/85">
                {activeHotspot.tag}
              </span>
              <span
                className={`font-display text-sm font-extrabold tabular-nums ${activeAccent.metricText}`}
              >
                {activeHotspot.metric}
              </span>
            </div>

            <p className="mt-2 font-display text-base font-extrabold leading-snug text-white sm:text-lg">
              {activeHotspot.headline}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-ocean-100/85">
              {activeHotspot.problemSolved}
            </p>
          </div>

          {/* Direct Clickable Reference Links */}
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {activeHotspot.citationIds.map((cid) => {
              const refItem = CITATIONS[cid];
              return (
                <a
                  key={cid}
                  href={refItem.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={refItem.fullTitle}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-ocean-200/30 bg-ocean-800/85 px-3.5 py-2 text-xs font-bold text-ocean-50 transition-colors hover:border-teal-bright hover:bg-teal-bright hover:text-ocean-900"
                >
                  <span>Referensi {refItem.label}</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
