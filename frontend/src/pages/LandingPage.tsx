import {
  ArrowDown,
  ArrowRight,
  Check,
  Clock,
  Cpu,
  LayoutDashboard,
  Lock,
  Menu,
  Mic,
  ShieldCheck,
  Smartphone,
  Waves,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ApprovalGateSimulator } from "../components/landing/ApprovalGateSimulator";
import {
  DEMO_TRANSPARENCY,
  GUARDRAILS,
  LOOP_PILLARS,
  PELELANG_MENUS,
  SCOPE_IN,
  SCOPE_OUT,
  SEED_PARTNER_GROUPS,
  type GuardrailItem,
} from "../components/landing/landingData";
import { useAuthStore } from "../stores/auth.store";

const SECTION_LINKS = [
  { id: "guardrail", label: "Guardrail" },
  { id: "alur", label: "4 Pilar" },
  { id: "simulator", label: "Simulasi" },
  { id: "peran", label: "Peran" },
  { id: "cakupan", label: "Cakupan" },
] as const;

function formatClock(totalSeconds: number): string {
  const h = String(Math.floor(totalSeconds / 3600)).padStart(2, "0");
  const m = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, "0");
  const s = String(totalSeconds % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

export function LandingPage() {
  const { user, status, bootstrap } = useAuthStore();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeGuardrail, setActiveGuardrail] = useState<GuardrailItem["id"]>("gate");
  const [activeSection, setActiveSection] = useState<string>("hero");
  const [isOverOcean, setIsOverOcean] = useState(false);
  const [countdown, setCountdown] = useState(1 * 3600 + 42 * 60 + 18);

  useEffect(() => {
    if (status === "idle") {
      void bootstrap();
    }
  }, [status, bootstrap]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 6138));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const revealEls = document.querySelectorAll(".avisa-reveal");
    const revealObs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
          }
        }
      },
      { threshold: 0.1 },
    );
    revealEls.forEach((el) => revealObs.observe(el));

    const secIds = ["hero", ...SECTION_LINKS.map((s) => s.id)];
    const secObs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveSection(entry.target.id);
          }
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
      if (oceanEdge) {
        setIsOverOcean(oceanEdge.getBoundingClientRect().top <= 64);
      } else {
        setIsOverOcean(window.scrollY > 560);
      }
    };
    updateHeaderTheme();
    window.addEventListener("scroll", updateHeaderTheme, { passive: true });
    window.addEventListener("resize", updateHeaderTheme);
    return () => {
      window.removeEventListener("scroll", updateHeaderTheme);
      window.removeEventListener("resize", updateHeaderTheme);
    };
  }, []);

  const primaryCtaTo = user ? (user.role === "mitra" ? "/mitra" : "/dashboard") : "/login";
  const primaryCtaLabel = user
    ? user.role === "mitra"
      ? "Portal Mitra"
      : "Papan Operasi"
    : "Masuk";
  const currentGuardrail = GUARDRAILS.find((g) => g.id === activeGuardrail) ?? GUARDRAILS[1];

  return (
    <div className="min-h-screen overflow-x-clip bg-ocean-900 text-ocean-50 selection:bg-teal-bright selection:text-ocean-900">
      {/* Fixed Translucent Header */}
      <header
        className={`fixed inset-x-0 top-0 z-40 h-16 border-b backdrop-blur-md transition-colors duration-300 ${
          isOverOcean
            ? "border-ocean-200/15 bg-ocean-900/55 shadow-lg shadow-black/15"
            : "border-white/45 bg-ocean-50/45"
        }`}
      >
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <a href="#hero" className="group flex shrink-0 items-center gap-2.5">
            <img
              src="/assets/brand/favicon.svg"
              alt="Logo Avisa"
              className="h-9 w-9 rounded-xl shadow-sm transition group-hover:scale-105"
            />
            <div>
              <span
                className={`block text-lg font-black leading-none tracking-tight transition-colors ${
                  isOverOcean ? "text-white" : "text-ocean-600"
                }`}
              >
                AVISA
              </span>
              <span
                className={`block text-[10px] font-bold uppercase tracking-wide transition-colors ${
                  isOverOcean ? "text-teal-bright" : "text-lagoon-teal"
                }`}
              >
                TPI Allocation Agent
              </span>
            </div>
          </a>

          <nav
            className={`hidden items-center gap-1 rounded-full border p-1 shadow-sm backdrop-blur-sm transition-colors md:flex ${
              isOverOcean
                ? "border-ocean-200/20 bg-ocean-800/55"
                : "border-ocean-200/65 bg-white/60"
            }`}
            aria-label="Navigasi landing page"
          >
            {SECTION_LINKS.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  activeSection === item.id
                    ? isOverOcean
                      ? "bg-lagoon-teal text-white"
                      : "bg-ocean-600 text-white"
                    : isOverOcean
                      ? "text-ocean-100 hover:bg-white/10 hover:text-white"
                      : "text-ocean-600 hover:bg-ocean-100/70"
                }`}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <a
              href="#simulator"
              className={`hidden items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition lg:inline-flex ${
                isOverOcean
                  ? "border-ocean-200/25 bg-white/10 text-white hover:bg-white/20"
                  : "border-ocean-200/70 bg-white/65 text-ocean-600 hover:bg-white/90"
              }`}
            >
              <ShieldCheck
                className={`h-3.5 w-3.5 ${isOverOcean ? "text-teal-bright" : "text-lagoon-teal"}`}
              />
              Uji Simulasi
            </a>
            <Link
              to={primaryCtaTo}
              className="inline-flex items-center gap-1.5 rounded-full bg-lagoon-teal px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-teal-bright hover:text-ocean-900"
            >
              <span>{primaryCtaLabel}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className={`rounded-lg p-2 transition md:hidden ${
                isOverOcean
                  ? "text-white hover:bg-white/10"
                  : "text-ocean-600 hover:bg-ocean-100/80"
              }`}
              aria-label="Buka menu navigasi"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div
            className={`border-t px-4 py-3 shadow-lg backdrop-blur-md md:hidden ${
              isOverOcean
                ? "border-ocean-200/15 bg-ocean-900/85"
                : "border-ocean-200/60 bg-ocean-50/90"
            }`}
          >
            <div className="grid grid-cols-2 gap-2">
              {SECTION_LINKS.map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`rounded-xl border px-3 py-2 text-center text-xs font-bold transition ${
                    isOverOcean
                      ? "border-ocean-200/20 bg-ocean-800/75 text-ocean-50"
                      : "border-ocean-200 bg-white/85 text-ocean-600"
                  }`}
                >
                  {item.label}
                </a>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* Floating section dots (xl) */}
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

      {/* HERO — Langit pagi menuju dermaga */}
      <section
        id="hero"
        className="avisa-sky-hero relative flex min-h-[100svh] flex-col justify-between overflow-hidden pt-16"
      >
        <svg
          className="pointer-events-none absolute inset-x-0 top-4 h-44 w-full opacity-85"
          viewBox="0 0 1200 200"
          fill="none"
          preserveAspectRatio="xMidYMin slice"
          aria-hidden="true"
        >
          <g className="avisa-cloud-drift">
            <path
              d="M80 90 C95 65 135 65 150 85 C170 72 205 82 210 105 L65 105 C62 96 68 90 80 90Z"
              fill="#FFFFFF"
              fillOpacity="0.78"
            />
            <path
              d="M920 75 C940 48 985 48 1005 70 C1030 58 1068 68 1074 92 L900 92 C898 82 908 75 920 75Z"
              fill="#FFFFFF"
              fillOpacity="0.76"
            />
            <path
              d="M560 50 C575 34 605 34 618 48 C634 40 660 48 664 64 L548 64 C547 56 552 50 560 50Z"
              fill="#FFFFFF"
              fillOpacity="0.62"
            />
          </g>
          <g className="avisa-gull-glide">
            <path
              d="M780 98 Q787 90 794 98 Q801 90 808 98"
              stroke="#1674B8"
              strokeWidth="2"
              strokeLinecap="round"
              fill="none"
              opacity="0.65"
            />
            <path
              d="M825 112 Q830 106 835 112 Q840 106 845 112"
              stroke="#1674B8"
              strokeWidth="1.8"
              strokeLinecap="round"
              fill="none"
              opacity="0.5"
            />
          </g>
        </svg>

        <div className="relative z-10 flex flex-1 items-center py-10 lg:py-8">
          <div className="mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-8">
            <div className="lg:col-span-6">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-ocean-200 bg-white/85 px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-ocean-600 shadow-sm">
                <span className="h-2 w-2 animate-pulse rounded-full bg-lagoon-teal" />
                AI Agent Alokasi TPI · Human-in-the-Loop
              </div>
              <h1 className="text-3xl font-black leading-[1.06] tracking-tight text-ocean-800 sm:text-4xl lg:text-5xl">
                Jangan Biarkan Tangkapan Pagi Turun Mutu Karena Koordinasi Lambat.
              </h1>
              <p className="mt-4 max-w-xl text-sm font-medium leading-relaxed text-ocean-700 sm:text-base">
                Pelelang di TPI cukup input batch sekali lewat ketik atau suara—dengan konfirmasi
                baca ulang sebelum jalan. <strong>Avisa</strong> menyusun alokasi sesuai kesegaran
                dan kapasitas mitra, menunggu <strong>Approval Gate</strong> pelelang, lalu
                menangani penawaran, nego, kunci deal, sampai redistribusi saat mitra diam.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  to={primaryCtaTo}
                  className="inline-flex items-center gap-2 rounded-full bg-ocean-600 px-6 py-3 text-xs font-extrabold text-white shadow-md transition hover:bg-ocean-700 sm:text-sm"
                >
                  <span>
                    {user ? `Buka ${primaryCtaLabel}` : "Masuk ke Papan Operasi / Portal Mitra"}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="#simulator"
                  className="inline-flex items-center gap-2 rounded-full border border-lagoon-teal/40 bg-white/90 px-5 py-3 text-xs font-extrabold text-ocean-600 shadow-sm transition hover:bg-white sm:text-sm"
                >
                  <span>Coba Simulasi Guardrail</span>
                  <ArrowDown className="h-4 w-4 text-lagoon-teal" />
                </a>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="avisa-float-slow overflow-hidden rounded-3xl border-2 border-white bg-ocean-800 shadow-2xl">
                <img
                  src="/assets/images/hero-tpi-pagi-16x9.jpg"
                  alt="Ilustrasi operasional dermaga TPI pagi hari"
                  className="h-56 w-full object-cover sm:h-72 lg:h-[310px]"
                />
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ocean-200/25 bg-ocean-900/95 px-4 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-teal-bright/35 bg-lagoon-teal/25 text-teal-bright">
                      <Mic className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-ocean-200">
                        Contoh Batch Demo · Baca Ulang Terkonfirmasi
                      </p>
                      <p className="text-xs font-extrabold text-white sm:text-sm">
                        120 kg Tongkol A → Resto/Pasar · 45 kg Cakalang B → Pengolah
                      </p>
                    </div>
                  </div>
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-400/20 px-3 py-1 font-mono text-xs font-bold text-amber-200"
                    title="Ilustrasi sisa waktu kesegaran batch"
                  >
                    <Clock className="h-3.5 w-3.5" />
                    {formatClock(countdown)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Horizon wave transition + 3 system facts */}
        <div className="relative z-10 w-full">
          <svg
            className="pointer-events-none block h-16 w-full sm:h-20"
            viewBox="0 0 1440 120"
            fill="none"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <g className="avisa-boat-bob" transform="translate(1150, 22)">
              <polygon points="28,0 28,44 6,44" fill="#1674B8" />
              <polygon points="32,8 32,44 50,44" fill="#0B4F8A" />
              <path d="M2,48 L56,48 L48,56 L8,56 Z" fill="#062C56" />
            </g>
            <g transform="translate(1310, 28)">
              <path d="M16,54 Q30,36 50,42 L58,60 L10,60 Z" fill="#0D9B9E" opacity="0.82" />
              <rect x="29" y="16" width="7" height="26" rx="1" fill="#E2F3FC" />
              <rect x="28" y="12" width="9" height="4" fill="#0B4F8A" />
              <polygon points="32.5,7 27,12 38,12" fill="#EA5D4A" />
            </g>
            <path
              className="avisa-wave-drift"
              d="M-30 68 C180 42 340 88 540 64 C740 40 920 88 1120 60 C1260 44 1360 62 1480 54 L1480 120 L-30 120 Z"
              fill="#2A8FD1"
              fillOpacity="0.72"
            />
            <path
              className="avisa-wave-reverse"
              d="M-30 82 C220 104 420 58 680 80 C920 102 1140 60 1480 84 L1480 120 L-30 120 Z"
              fill="#1674B8"
            />
            <path
              d="M0 94 C260 76 520 112 820 90 C1060 72 1280 104 1440 90 L1440 120 L0 120 Z"
              fill="#1063A6"
            />
          </svg>

          <div id="hero-ocean-edge" className="border-t border-ocean-200/15 bg-[#1063A6] py-4">
            <div className="mx-auto grid max-w-7xl grid-cols-1 gap-3 px-4 sm:grid-cols-3 sm:px-6 lg:px-8">
              <div className="flex items-center gap-3 rounded-2xl border border-ocean-200/25 bg-ocean-600/80 px-4 py-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ocean-bright text-white">
                  <Cpu className="h-4 w-4" />
                </span>
                <div>
                  <strong className="block text-sm leading-tight text-white">
                    14 Tool Agent Terukur
                  </strong>
                  <span className="text-xs text-ocean-100">
                    Goal, thinking &amp; tool call tersimpan di trace
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-2xl border border-teal-bright/35 bg-ocean-600/80 px-4 py-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lagoon-teal text-white">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div>
                  <strong className="block text-sm leading-tight text-white">
                    Approval Gate di Server
                  </strong>
                  <span className="text-xs text-ocean-100">
                    Harga, batas nego &amp; izin dikunci kode backend
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-2xl border border-lock-green/35 bg-ocean-600/80 px-4 py-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lock-green text-white">
                  <Lock className="h-4 w-4" />
                </span>
                <div>
                  <strong className="block text-sm leading-tight text-white">
                    Kunci Deal Transaksional
                  </strong>
                  <span className="text-xs text-ocean-100">
                    Reservasi DB mencegah satu batch terjual ganda
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* DEEP OCEAN MAIN CONTENT */}
      <main className="avisa-ocean-main relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <span
            className="avisa-bubble"
            style={
              {
                left: "7%",
                width: "10px",
                height: "10px",
                "--dur": "11s",
                "--delay": "0s",
              } as React.CSSProperties
            }
          />
          <span
            className="avisa-bubble"
            style={
              {
                left: "24%",
                width: "7px",
                height: "7px",
                "--dur": "9s",
                "--delay": "2s",
              } as React.CSSProperties
            }
          />
          <span
            className="avisa-bubble"
            style={
              {
                left: "51%",
                width: "12px",
                height: "12px",
                "--dur": "13s",
                "--delay": "1s",
              } as React.CSSProperties
            }
          />
          <span
            className="avisa-bubble"
            style={
              {
                left: "76%",
                width: "9px",
                height: "9px",
                "--dur": "10s",
                "--delay": "3.2s",
              } as React.CSSProperties
            }
          />
          <span
            className="avisa-bubble"
            style={
              {
                left: "91%",
                width: "13px",
                height: "13px",
                "--dur": "14s",
                "--delay": "1.6s",
              } as React.CSSProperties
            }
          />
        </div>

        {/* SECTION 2: 3 GUARDRAILS */}
        <section id="guardrail" className="relative z-10 py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="avisa-reveal mb-10 text-center">
              <span className="inline-block rounded-full border border-ocean-200/30 bg-ocean-900/75 px-4 py-1 text-xs font-extrabold uppercase tracking-wider text-teal-bright">
                Kenapa Bukan Sekadar Chatbot?
              </span>
              <h2 className="mt-3 text-2xl font-black tracking-tight text-white sm:text-4xl">
                Tiga Lapis Guardrail di Balik Layar Server
              </h2>
              <p className="mx-auto mt-2.5 max-w-2xl text-sm text-ocean-100/90">
                Board web menampilkan state nyata, Approval Gate, dan jejak keputusan agent. Chat
                hanya pintu masuk—aturan bisnis tetap dijaga kode server.
              </p>
            </div>

            <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
              <div className="avisa-reveal space-y-3 lg:col-span-4">
                {GUARDRAILS.map((item) => {
                  const active = item.id === activeGuardrail;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveGuardrail(item.id)}
                      className={`flex w-full items-center gap-3.5 rounded-2xl border p-4 text-left transition ${
                        active
                          ? "border-teal-bright bg-ocean-bright/35 shadow-[0_0_0_3px_rgba(22,184,179,0.22)]"
                          : "border-ocean-200/20 bg-ocean-800/70 hover:border-ocean-200/50 hover:bg-ocean-600/55"
                      }`}
                    >
                      <span
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-black ${
                          active ? "bg-lagoon-teal text-white" : "bg-ocean-900 text-ocean-200"
                        }`}
                      >
                        {item.step}
                      </span>
                      <div>
                        <p className="text-sm font-extrabold text-white">{item.title}</p>
                        <p className="mt-0.5 text-xs text-ocean-100/85">{item.shortLabel}</p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="avisa-reveal lg:col-span-4">
                <div className="overflow-hidden rounded-3xl border-2 border-ocean-200/30 bg-ocean-800 shadow-2xl">
                  <img
                    src="/assets/images/spot-approval-gate.jpg"
                    alt="Ilustrasi perisai Approval Gate dan timer kesegaran"
                    className="h-64 w-full object-cover sm:h-72"
                  />
                </div>
              </div>

              <div className="avisa-reveal lg:col-span-4">
                <div className="relative overflow-hidden rounded-3xl border border-teal-bright/35 bg-gradient-to-br from-lagoon-teal to-[#076e78] p-6 shadow-2xl">
                  <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-white/10" />
                  <span className="inline-block rounded-full bg-white/20 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
                    {currentGuardrail.badgeText}
                  </span>
                  <h3 className="mt-3 text-xl font-black leading-snug text-white">
                    {currentGuardrail.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-teal-50">
                    {currentGuardrail.summary}
                  </p>
                  <div className="mt-5 rounded-xl border border-white/20 bg-ocean-900/55 px-3.5 py-2.5 font-mono text-[11px] leading-relaxed text-ocean-50">
                    {currentGuardrail.serverRule}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3: 4 PILLARS */}
        <section id="alur" className="relative z-10 py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="avisa-reveal mb-10 text-center">
              <span className="inline-block rounded-full border border-ocean-200/30 bg-ocean-900/75 px-4 py-1 text-xs font-extrabold uppercase tracking-wider text-ocean-100">
                Loop Operasional Terkunci
              </span>
              <h2 className="mt-3 text-2xl font-black tracking-tight text-white sm:text-4xl">
                Empat Pilar Alur Avisa di Dermaga
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {LOOP_PILLARS.map((pillar) => (
                <article
                  key={pillar.code}
                  className="avisa-glass-card avisa-reveal grid grid-cols-1 overflow-hidden rounded-2xl sm:grid-cols-12"
                >
                  <div className="min-h-[180px] overflow-hidden bg-ocean-800 sm:col-span-5">
                    <img
                      src={pillar.image}
                      alt={pillar.imageAlt}
                      className="h-full w-full object-cover transition duration-500 hover:scale-105"
                    />
                  </div>
                  <div className="flex flex-col justify-between p-5 sm:col-span-7">
                    <div>
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-ocean-bright px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-white">
                        {pillar.num} · {pillar.code}
                      </span>
                      <h3 className="mt-2.5 text-base font-extrabold text-white">{pillar.title}</h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-ocean-100/90">
                        {pillar.description}
                      </p>
                      <ul className="mt-3 space-y-1.5">
                        {pillar.bullets.map((bullet) => (
                          <li
                            key={bullet}
                            className="flex items-start gap-2 text-xs text-ocean-50/90"
                          >
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-bright" />
                            <span>{bullet}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <p className={`mt-4 text-[11px] font-bold ${pillar.accentClass}`}>
                      {pillar.highlight}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 4: INTERACTIVE SIMULATOR */}
        <section id="simulator" className="relative z-10 py-16 sm:py-20">
          <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
            <div className="avisa-reveal mb-7 text-center">
              <span className="inline-block rounded-full border border-teal-bright/40 bg-ocean-900/75 px-4 py-1 text-xs font-extrabold uppercase tracking-wider text-teal-bright">
                Uji Coba Interaktif
              </span>
              <h2 className="mt-3 text-2xl font-black tracking-tight text-white sm:text-4xl">
                Coba Sendiri Approval Gate &amp; Anti-Manipulasi
              </h2>
              <p className="mx-auto mt-2 max-w-2xl text-sm text-ocean-100/90">
                Skenario tunggal memakai data mitra &amp; harga dari{" "}
                <code className="rounded bg-ocean-900/70 px-1.5 py-0.5 text-xs text-teal-bright">
                  backend/src/db/seed.ts
                </code>
                . Bandingkan alokasi terukur Avisa dengan harga tengkulak lokal.
              </p>
            </div>

            <div className="avisa-reveal">
              <ApprovalGateSimulator primaryCtaTo={primaryCtaTo} />
            </div>
          </div>
        </section>

        {/* SECTION 5: ROLES */}
        <section id="peran" className="relative z-10 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="avisa-reveal mb-10 text-center">
              <span className="inline-block rounded-full border border-ocean-200/30 bg-ocean-900/75 px-4 py-1 text-xs font-extrabold uppercase tracking-wider text-ocean-100">
                Dua Tampilan Sesuai Peran
              </span>
              <h2 className="mt-3 text-2xl font-black tracking-tight text-white sm:text-4xl">
                Papan Desktop Pelelang &amp; Portal Mobile Mitra
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="avisa-glass-card avisa-reveal rounded-3xl p-6 sm:p-7">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-ocean-bright px-3 py-1 text-[11px] font-extrabold uppercase text-white">
                    <LayoutDashboard className="h-3.5 w-3.5" />
                    Desktop Board
                  </span>
                  <span className="font-mono text-xs text-ocean-200">/dashboard</span>
                </div>
                <h3 className="mt-4 text-xl font-black text-white">Pelelang / Koperasi TPI</h3>
                <p className="mt-2 text-xs leading-relaxed text-ocean-100/90 sm:text-sm">
                  Enam modul terintegrasi dengan autentikasi berbasis role di server untuk mengawal
                  seluruh siklus tangkapan harian.
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  {PELELANG_MENUS.map((menu) => (
                    <div
                      key={menu}
                      className="rounded-xl border border-ocean-200/20 bg-ocean-900/55 px-3 py-2 text-xs font-semibold text-ocean-50"
                    >
                      {menu}
                    </div>
                  ))}
                </div>
              </div>

              <div className="avisa-glass-card avisa-reveal rounded-3xl p-6 sm:p-7">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-lagoon-teal px-3 py-1 text-[11px] font-extrabold uppercase text-white">
                    <Smartphone className="h-3.5 w-3.5" />
                    Mobile-First
                  </span>
                  <span className="font-mono text-xs text-ocean-200">/mitra</span>
                </div>
                <h3 className="mt-4 text-xl font-black text-white">
                  Mitra Pembeli (Resto · Pasar · Pengolah)
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-ocean-100/90 sm:text-sm">
                  Lihat penawaran aktif langsung dari ponsel, lalu terima, tolak, atau ajukan nego
                  dengan batas pengaman server.
                </p>
                <div className="mt-4 space-y-2">
                  {SEED_PARTNER_GROUPS.map((group) => (
                    <div
                      key={group.label}
                      className="rounded-xl border border-ocean-200/20 bg-ocean-900/55 px-3.5 py-2.5"
                    >
                      <p className="text-[11px] font-bold uppercase tracking-wide text-teal-bright">
                        {group.label}
                      </p>
                      <p className="mt-0.5 text-xs text-ocean-50/90">{group.items}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 6: SCOPE & TRANSPARENCY + CTA */}
        <section id="cakupan" className="relative z-10 pb-28 pt-12 sm:pt-16">
          <div className="mx-auto max-w-6xl space-y-8 px-4 sm:px-6 lg:px-8">
            <div className="avisa-reveal grid grid-cols-1 gap-5 lg:grid-cols-3">
              <div className="rounded-2xl border border-lock-green/35 bg-ocean-900/80 p-5">
                <h3 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-emerald-300">
                  <Check className="h-4 w-4" />
                  Di Dalam Cakupan
                </h3>
                <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ocean-50/90">
                  {SCOPE_IN.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lock-green" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-urgency-coral/35 bg-ocean-900/80 p-5">
                <h3 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-rose-300">
                  <XCircle className="h-4 w-4" />
                  Di Luar Cakupan (Terkunci)
                </h3>
                <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ocean-50/90">
                  {SCOPE_OUT.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-urgency-coral" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-teal-bright/35 bg-ocean-900/80 p-5">
                <h3 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-teal-bright">
                  <ShieldCheck className="h-4 w-4" />
                  Transparansi Mode Demo
                </h3>
                <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ocean-50/90">
                  {DEMO_TRANSPARENCY.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-bright" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="avisa-reveal flex flex-col items-start justify-between gap-5 rounded-3xl border border-ocean-200/25 bg-gradient-to-br from-ocean-600/90 to-ocean-900/95 p-7 shadow-2xl md:flex-row md:items-center">
              <div>
                <h3 className="text-2xl font-black text-white">Siap Menguji Alur Lengkap Avisa?</h3>
                <p className="mt-1.5 max-w-xl text-sm text-ocean-100/90">
                  Masuk sebagai <strong>Pelelang TPI</strong> atau salah satu akun{" "}
                  <strong>Mitra demo sintetis</strong> untuk mencoba input batch, Approval Gate,
                  penguncian deal, dan trace 14 tool agent.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-3">
                <a
                  href="#simulator"
                  className="rounded-full border border-white/25 bg-white/10 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-white/20 sm:text-sm"
                >
                  Ulangi Simulasi
                </a>
                <Link
                  to={primaryCtaTo}
                  className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-teal-bright to-lagoon-teal px-6 py-2.5 text-xs font-extrabold text-ocean-900 shadow-lg transition hover:brightness-110 sm:text-sm"
                >
                  <span>{user ? `Buka ${primaryCtaLabel}` : "Masuk dengan Akun Demo"}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>

          <svg
            className="pointer-events-none absolute inset-x-0 bottom-0 h-24 w-full opacity-65"
            viewBox="0 0 1440 120"
            fill="none"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M0 120 L0 70 Q20 40 35 72 Q52 30 68 78 Q88 50 105 90 L130 120 Z"
              fill="#07315E"
            />
            <path
              d="M110 120 Q125 65 142 88 Q158 55 175 92 L195 120 Z"
              fill="#0B4A82"
              opacity="0.7"
            />
            <path
              d="M1260 120 Q1278 60 1295 85 Q1315 35 1335 78 Q1360 45 1385 75 Q1410 38 1440 70 L1440 120 Z"
              fill="#07315E"
            />
            <path
              d="M1160 120 Q1180 75 1198 95 Q1215 65 1235 100 L1255 120 Z"
              fill="#0D9B9E"
              opacity="0.35"
            />
            <path
              d="M0 108 C360 88 720 118 1080 96 C1260 86 1380 100 1440 94 L1440 120 L0 120 Z"
              fill="#03142B"
            />
          </svg>
        </section>
      </main>

      <footer className="border-t border-ocean-200/15 bg-[#03142B] py-5 text-xs text-ocean-200/80">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 font-bold text-ocean-50">
            <Waves className="h-4 w-4 text-teal-bright" />
            <span>AVISA — AI Agent Alokasi &amp; Distribusi TPI</span>
          </div>
          <div>Distribute · Communicate · Lock Deal · Adapt</div>
        </div>
      </footer>
    </div>
  );
}
