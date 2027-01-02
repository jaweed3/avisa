import { ArrowRight, Compass, RotateCcw, Send, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { api, extractApiError, unwrap } from "../../lib/api";
import { gsap } from "../../lib/gsap";
import { useAuthStore } from "../../stores/auth.store";
import type { ApiEnvelope } from "../../types/api";
import { MascotPortrait } from "./MascotPortrait";
import {
  getContextTeaser,
  getQuickChips,
  IDLE_ROTATION,
  normalizeMascotPose,
  POSE_META,
  type GuideUserRole,
  type MascotPose,
} from "./mascotPoses";

interface GuideResponseData {
  reply: string;
  pose: string;
  links: Array<{ path: string; label: string }>;
  source: "llm" | "fallback";
}

interface CompanionMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  pose?: MascotPose;
  links?: Array<{ path: string; label: string }>;
  source?: "llm" | "fallback";
}

function makeWelcomeMessage(role: GuideUserRole): CompanionMessage {
  const text =
    role === "pelelang"
      ? "Halo! Aku Avisa, pemandu operasional TPI. Tanya seputar alur tangkapan, stok, Approval Gate, atau kendala teknis. Aku hanya membantu tanya jawab dan navigasi, tidak mengubah data."
      : role === "mitra"
        ? "Halo! Aku Avisa, pemandu Portal Mitra. Tanyakan cara menanggapi penawaran, mengatur Kebutuhan Harian, atau menautkan WhatsApp. Aku hanya membantu tanya jawab dan navigasi."
        : "Halo! Aku Avisa. Mau kenalan dengan 4 pilar operasional TPI, guardrail anti-manipulasi, atau batasan scope proyek ini? Tanya aja di sini!";
  return {
    id: "welcome",
    role: "assistant",
    text,
    pose: "greeting",
  };
}

let msgSeq = 0;
function nextMsgId(prefix: string): string {
  msgSeq += 1;
  return `${prefix}-${Date.now()}-${msgSeq}`;
}

export function AvisaCompanion() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const role: GuideUserRole = user?.role ?? "public";

  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [teaserHidden, setTeaserHidden] = useState(false);
  const [idleIndex, setIdleIndex] = useState(0);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<CompanionMessage[]>(() => [makeWelcomeMessage(role)]);
  const [activePose, setActivePose] = useState<MascotPose>("greeting");

  const threadEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const perchedRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  const flipOriginRef = useRef<DOMRect | null>(null);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const prevRoleRef = useRef<GuideUserRole>(role);

  const prefersReducedMotion = () =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const handleOpen = useCallback(() => {
    if (open || closing) return;
    flipOriginRef.current = launcherRef.current?.getBoundingClientRect() ?? null;
    setHovered(false);
    setOpen(true);
  }, [open, closing]);

  const handleClose = useCallback(() => {
    if (!open || closing) return;
    timelineRef.current?.kill();

    const perched = perchedRef.current;
    const card = cardRef.current;
    const container = containerRef.current;

    if (prefersReducedMotion() || !perched || !card || !container) {
      setOpen(false);
      setClosing(false);
      return;
    }

    setClosing(true);
    const perchedRect = perched.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const targetSize = window.innerWidth >= 640 ? 112 : 96;
    const targetLeft = containerRect.right - targetSize;
    const targetTop = containerRect.bottom - targetSize - 4;
    const dx = targetLeft - perchedRect.left;
    const dy = targetTop - perchedRect.top;
    const targetScale = targetSize / Math.max(1, perchedRect.width);

    const tl = gsap.timeline({
      onComplete: () => {
        timelineRef.current = null;
        setOpen(false);
        setClosing(false);
      },
    });
    timelineRef.current = tl;

    tl.to(
      card,
      {
        opacity: 0,
        scale: 0.88,
        y: 22,
        duration: 0.24,
        ease: "power2.in",
      },
      0,
    ).to(
      perched,
      {
        x: dx,
        y: dy,
        scale: targetScale,
        rotation: 6,
        duration: 0.34,
        ease: "power3.inOut",
      },
      0.04,
    );
  }, [open, closing]);

  useLayoutEffect(() => {
    if (!open || closing) return;
    const perched = perchedRef.current;
    const card = cardRef.current;
    const from = flipOriginRef.current;
    flipOriginRef.current = null;

    if (prefersReducedMotion() || !perched || !card) return;

    timelineRef.current?.kill();
    const tl = gsap.timeline({
      onComplete: () => {
        timelineRef.current = null;
      },
    });
    timelineRef.current = tl;

    if (from) {
      const to = perched.getBoundingClientRect();
      const dx = from.left - to.left;
      const dy = from.top - to.top;
      const startScale = from.width / Math.max(1, to.width);
      tl.fromTo(
        perched,
        { x: dx, y: dy, scale: startScale, rotation: -8 },
        {
          x: 0,
          y: 0,
          scale: 1,
          rotation: 0,
          duration: 0.52,
          ease: "back.out(1.4)",
          clearProps: "transform",
        },
        0,
      );
    } else {
      tl.fromTo(
        perched,
        { opacity: 0, scale: 0.72, y: 18 },
        {
          opacity: 1,
          scale: 1,
          y: 0,
          duration: 0.36,
          ease: "back.out(1.4)",
          clearProps: "transform,opacity",
        },
        0,
      );
    }

    tl.fromTo(
      card,
      { opacity: 0, scale: 0.86, y: 26 },
      {
        opacity: 1,
        scale: 1,
        y: 0,
        duration: 0.4,
        ease: "power3.out",
        clearProps: "transform,opacity",
      },
      0.08,
    );

    return () => {
      tl.kill();
    };
  }, [open, closing]);

  useEffect(() => {
    return () => {
      timelineRef.current?.kill();
    };
  }, []);

  useEffect(() => {
    if (prevRoleRef.current !== role) {
      prevRoleRef.current = role;
      setMessages([makeWelcomeMessage(role)]);
      setActivePose("greeting");
      setTeaserHidden(false);
    }
  }, [role]);

  useEffect(() => {
    if (open || hovered) return;
    const timer = window.setInterval(() => {
      setIdleIndex((prev) => (prev + 1) % IDLE_ROTATION.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [open, hovered]);

  useEffect(() => {
    if (!open || closing) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 220);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node && !containerRef.current?.contains(e.target)) {
        handleClose();
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [open, closing, handleClose]);

  useEffect(() => {
    const onExternalOpen = (ev: Event) => {
      const detail = (ev as CustomEvent<{ question?: string }>).detail;
      if (detail?.question) {
        setInput(detail.question);
      }
      handleOpen();
    };
    window.addEventListener("avisa:open-companion", onExternalOpen);
    return () => window.removeEventListener("avisa:open-companion", onExternalOpen);
  }, [handleOpen]);

  useEffect(() => {
    if (open) {
      threadEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, busy, open]);

  const launcherPose: MascotPose = hovered ? "listening" : (IDLE_ROTATION[idleIndex] ?? "greeting");
  const headerPose: MascotPose = busy ? "loading" : input.trim() ? "listening" : activePose;
  const moodLabel = POSE_META[headerPose].mood;
  const teaserText = getContextTeaser(pathname, role);
  const quickChips = getQuickChips(pathname, role);

  // Angkat sedikit & geser agak ke kiri agar tampil lebih lega; di /tpi/intake naik di atas composer.
  const positionClass = pathname.startsWith("/tpi/intake")
    ? "bottom-28 right-5 sm:bottom-30 sm:right-9"
    : "bottom-7 right-5 sm:bottom-9 sm:right-10";

  const askQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (question.length < 2 || busy) return;

    setInput("");
    setBusy(true);
    setActivePose("loading");

    const history = messages
      .filter((m) => m.id !== "welcome")
      .slice(-4)
      .map((m) => ({ role: m.role, content: m.text.slice(0, 400) }));

    setMessages((prev) => [...prev, { id: nextMsgId("u"), role: "user", text: question }]);

    try {
      const res = await api.post<ApiEnvelope<GuideResponseData>>("/api/guide/ask", {
        question,
        current_path: pathname,
        ...(history.length > 0 ? { history } : {}),
      });
      const data = unwrap(res);
      const nextPose = normalizeMascotPose(data.pose);
      setActivePose(nextPose);
      setMessages((prev) => [
        ...prev,
        {
          id: nextMsgId("a"),
          role: "assistant",
          text: data.reply,
          pose: nextPose,
          links: data.links,
          source: data.source,
        },
      ]);
    } catch (err) {
      setActivePose("error");
      setMessages((prev) => [
        ...prev,
        {
          id: nextMsgId("e"),
          role: "assistant",
          text: `${extractApiError(err)} Coba tanyakan kembali sebentar lagi.`,
          pose: "error",
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void askQuestion(input);
  };

  const handleNavigate = (path: string, label: string) => {
    setActivePose("celebrate");
    void navigate(path);
    setMessages((prev) => [
      ...prev,
      {
        id: nextMsgId("nav"),
        role: "assistant",
        text: `Sip, aku arahkan ke ${label}! Ada hal lain yang mau ditanyakan di halaman ini?`,
        pose: "celebrate",
      },
    ]);
  };

  const handleReset = () => {
    setMessages([makeWelcomeMessage(role)]);
    setActivePose("greeting");
    setInput("");
  };

  return (
    <div ref={containerRef} className={`fixed z-[80] flex flex-col items-end ${positionClass}`}>
      {open ? (
        <div className="relative pt-6 sm:pt-7">
          {/* Maskot transparan terbang mulus dari kanan bawah ke kiri atas popup bar */}
          <div
            ref={perchedRef}
            className="pointer-events-none absolute -top-2 left-1 z-20 origin-top-left will-change-transform sm:-top-3 sm:left-1"
          >
            <MascotPortrait
              pose={closing ? "greeting" : headerPose}
              size="custom"
              className="h-20 w-20 drop-shadow-[0_10px_18px_rgba(4,26,54,0.34)] sm:h-24 sm:w-24"
            />
          </div>

          <section
            ref={cardRef}
            role="dialog"
            aria-label="Pemandu interaktif Avisa"
            className="flex h-[min(510px,calc(100vh-8rem))] w-[calc(100vw-2.5rem)] max-w-[376px] origin-bottom-right flex-col overflow-hidden rounded-3xl border border-ocean-200/80 bg-white shadow-2xl shadow-ocean-900/20 will-change-transform"
          >
            {/* Header ocean blue */}
            <header className="relative flex shrink-0 items-center justify-between gap-2 bg-gradient-to-r from-ocean-700 to-ocean-600 py-3 pl-24 pr-3.5 text-white sm:pl-28">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h2 className="truncate font-display text-sm font-bold leading-tight text-white">
                    Tanya Avisa
                  </h2>
                  <span className="inline-flex shrink-0 items-center rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold text-sky-50">
                    {moodLabel}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-sky-100/90">
                  Pemandu aplikasi · Baca saja
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={handleReset}
                  title="Mulai ulang obrolan"
                  aria-label="Mulai ulang obrolan"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-sky-100 transition-colors hover:bg-white/15 hover:text-white"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  title="Tutup pemandu"
                  aria-label="Tutup pemandu Avisa"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-sky-100 transition-colors hover:bg-white/15 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </header>

            {/* Read-only notice strip */}
            <div className="flex shrink-0 items-center gap-1.5 border-b border-ocean-100 bg-ocean-50/75 px-3.5 py-1.5 text-[11px] font-medium text-ocean-800">
              <Compass className="h-3.5 w-3.5 shrink-0 text-lagoon-teal" />
              <span className="truncate">Mode baca saja: panduan fitur &amp; pintasan halaman</span>
            </div>

            {/* Chat thread */}
            <div className="flex-1 space-y-3 overflow-y-auto bg-gradient-to-b from-slate-50/70 to-white px-3.5 py-3">
              {messages.map((msg) =>
                msg.role === "user" ? (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-ocean-700 px-3 py-2 text-xs leading-relaxed text-white shadow-xs">
                      {msg.text}
                    </div>
                  </div>
                ) : (
                  <div key={msg.id} className="flex items-start gap-2">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-ocean-100 bg-ocean-50">
                      <MascotPortrait
                        pose={msg.pose ?? "informing"}
                        size="sm"
                        className="h-8 w-8"
                      />
                    </span>
                    <div className="min-w-0 max-w-[85%] space-y-2 rounded-2xl rounded-tl-sm border border-slate-200/80 bg-white px-3 py-2 text-xs leading-relaxed text-slate-700 shadow-2xs">
                      <p>{msg.text}</p>
                      {msg.links && msg.links.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {msg.links.map((link) => (
                            <button
                              key={link.path}
                              type="button"
                              onClick={() => handleNavigate(link.path, link.label)}
                              className="inline-flex items-center gap-1 rounded-lg border border-ocean-200 bg-ocean-50 px-2 py-1 text-[11px] font-semibold text-ocean-800 transition-colors hover:bg-ocean-100"
                            >
                              {link.label}
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          ))}
                        </div>
                      )}
                      {msg.source && (
                        <p className="text-[10px] font-medium text-slate-400">
                          {msg.source === "llm" ? "Dijawab AI Service" : "Panduan Deterministik"}
                        </p>
                      )}
                    </div>
                  </div>
                ),
              )}

              {busy && (
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-ocean-100 bg-ocean-50">
                    <MascotPortrait pose="loading" size="sm" className="h-8 w-8" />
                  </span>
                  <div className="rounded-2xl rounded-tl-sm border border-slate-200/80 bg-white px-3 py-2 text-xs text-slate-500">
                    Avisa sedang menyiapkan penjelasan...
                  </div>
                </div>
              )}

              {messages.length <= 2 && !busy && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {quickChips.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => void askQuestion(chip)}
                      className="rounded-full border border-ocean-200/90 bg-white px-2.5 py-1 text-[11px] font-medium text-ocean-800 transition-colors hover:border-ocean-400 hover:bg-ocean-50"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              )}
              <div ref={threadEndRef} />
            </div>

            {/* Read-only Q&A input */}
            <form
              onSubmit={handleSubmit}
              className="flex shrink-0 items-center gap-2 border-t border-slate-200/80 bg-white px-3 py-2.5"
            >
              <input
                ref={inputRef}
                type="text"
                lang="id"
                spellCheck={false}
                value={input}
                disabled={busy}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Tanya seputar Avisa..."
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-ocean-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-ocean-100 disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={busy || input.trim().length < 2}
                aria-label="Kirim pertanyaan ke Avisa"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-ocean-600 text-white transition-colors hover:bg-ocean-700 disabled:bg-slate-200 disabled:text-slate-400"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </section>
        </div>
      ) : (
        /* Floating transparent bouncing mascot launcher (tanpa bulatan/border) */
        <div className="flex items-end gap-1.5">
          {!teaserHidden && !pathname.startsWith("/tpi/intake") && (
            <div className="avisa-pose-swap mb-9 flex items-center gap-1.5 rounded-2xl rounded-br-xs border border-ocean-200/90 bg-white/95 py-1.5 pl-3 pr-1.5 text-xs font-semibold text-ocean-900 shadow-lg shadow-ocean-900/10 backdrop-blur-md sm:mb-11">
              <button
                type="button"
                onClick={handleOpen}
                className="whitespace-nowrap transition-colors hover:text-ocean-600"
              >
                {teaserText}
              </button>
              <button
                type="button"
                onClick={() => setTeaserHidden(true)}
                aria-label="Sembunyikan balon sapaan"
                className="inline-flex h-5 w-5 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          <div
            className="relative flex flex-col items-center"
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
          >
            <button
              ref={launcherRef}
              type="button"
              onClick={handleOpen}
              onFocus={() => setHovered(true)}
              onBlur={() => setHovered(false)}
              aria-expanded={false}
              aria-label="Buka pemandu interaktif Avisa"
              className="group relative flex h-24 w-24 cursor-pointer items-center justify-center focus:outline-none sm:h-28 sm:w-28"
            >
              <span
                className={`flex h-full w-full items-center justify-center ${
                  hovered ? "scale-105 transition-transform duration-200" : "avisa-mascot-hop"
                }`}
              >
                <MascotPortrait
                  pose={launcherPose}
                  size="custom"
                  className="h-24 w-24 drop-shadow-[0_12px_20px_rgba(4,26,54,0.34)] sm:h-28 sm:w-28"
                />
              </span>
            </button>
            <span
              aria-hidden="true"
              className={`-mt-1 h-2 w-14 rounded-full bg-ocean-900/25 blur-[2px] transition-opacity sm:w-16 ${
                hovered ? "opacity-50" : "avisa-mascot-shadow opacity-100"
              }`}
            />
          </div>
        </div>
      )}
    </div>
  );
}
