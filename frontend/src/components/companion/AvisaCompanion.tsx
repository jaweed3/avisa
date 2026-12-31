import { ArrowRight, Compass, RotateCcw, Send, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { api, extractApiError, unwrap } from "../../lib/api";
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
  const [hovered, setHovered] = useState(false);
  const [teaserHidden, setTeaserHidden] = useState(false);
  const [idleIndex, setIdleIndex] = useState(0);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<CompanionMessage[]>(() => [makeWelcomeMessage(role)]);
  const [activePose, setActivePose] = useState<MascotPose>("greeting");

  const threadEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const prevRoleRef = useRef<GuideUserRole>(role);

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
    if (!open) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 140);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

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

  // Di /tpi/intake geser naik agar tidak menutupi tombol kirim composer bawah.
  const positionClass = pathname.startsWith("/tpi/intake")
    ? "bottom-24 right-4 sm:right-5"
    : "bottom-5 right-4 sm:right-5";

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
    <div className={`fixed z-[80] flex flex-col items-end ${positionClass}`}>
      {open && (
        <section
          role="dialog"
          aria-label="Pemandu interaktif Avisa"
          className="avisa-companion-open mb-3 flex h-[min(510px,calc(100vh-7.5rem))] w-[calc(100vw-2rem)] max-w-[372px] flex-col overflow-hidden rounded-3xl border border-ocean-200/80 bg-white shadow-2xl shadow-ocean-900/20"
        >
          {/* Header ocean blue */}
          <header className="relative flex shrink-0 items-center justify-between gap-2 bg-gradient-to-r from-ocean-700 to-ocean-600 px-3.5 py-2.5 text-white">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/25 bg-white/15 backdrop-blur-xs">
                <MascotPortrait pose={headerPose} size="md" />
              </div>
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
                onClick={() => setOpen(false)}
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
                    <MascotPortrait pose={msg.pose ?? "informing"} size="sm" className="h-8 w-8" />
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
      )}

      {/* Floating bouncing mascot launcher */}
      <div className="flex items-end gap-2">
        {!open && !teaserHidden && !pathname.startsWith("/tpi/intake") && (
          <div className="avisa-pose-swap flex items-center gap-1.5 rounded-2xl rounded-br-xs border border-ocean-200/90 bg-white/95 py-1.5 pl-3 pr-1.5 text-xs font-semibold text-ocean-900 shadow-lg shadow-ocean-900/10 backdrop-blur-md">
            <button
              type="button"
              onClick={() => setOpen(true)}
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
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            onFocus={() => setHovered(true)}
            onBlur={() => setHovered(false)}
            aria-expanded={open}
            aria-label={open ? "Tutup pemandu Avisa" : "Buka pemandu interaktif Avisa"}
            className="group relative flex h-16 w-16 cursor-pointer items-center justify-center rounded-full focus:outline-none"
          >
            <span
              className={`flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border-2 border-ocean-200 bg-gradient-to-br from-sky-50 via-white to-ocean-100 shadow-xl shadow-ocean-900/20 ring-4 ring-white/80 transition-colors group-hover:border-ocean-400 group-focus-visible:ring-ocean-300 ${
                open || hovered ? "" : "avisa-mascot-hop"
              }`}
            >
              <MascotPortrait
                pose={open ? "done" : launcherPose}
                size="lg"
                className="h-14 w-14 pt-1"
              />
            </span>
          </button>
          <span
            aria-hidden="true"
            className={`mt-0.5 h-1.5 w-10 rounded-full bg-ocean-900/20 blur-[1px] transition-opacity ${
              open || hovered ? "opacity-0" : "avisa-mascot-shadow opacity-100"
            }`}
          />
        </div>
      </div>
    </div>
  );
}
