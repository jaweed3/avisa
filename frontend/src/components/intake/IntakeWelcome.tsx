import { Anchor, ArrowUpRight, Fish, Flame, Sparkles } from "lucide-react";
import { PROMPT_CHIPS, type PromptChip } from "./types";

interface IntakeWelcomeProps {
  onPickPrompt: (prompt: string) => void;
  disabled?: boolean;
}

const CHIP_ICON = {
  fish: Fish,
  flame: Flame,
  anchor: Anchor,
  sparkles: Sparkles,
} as const;

export function IntakeWelcome({ onPickPrompt, disabled = false }: IntakeWelcomeProps) {
  return (
    <div className="mx-auto flex h-full w-full max-w-2xl flex-col items-center justify-center px-2 py-8 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-ocean-600 via-ocean-bright to-lagoon-teal shadow-[0_14px_30px_-10px_rgba(11,79,138,0.55)]">
        <img
          src="/assets/logos/png/logo-avisa-dark-bg.png"
          alt="Logo Avisa"
          className="h-10 w-10 object-contain"
        />
      </div>

      <h1 className="mt-5 font-display text-2xl font-bold tracking-[-0.02em] text-ocean-900 sm:text-3xl">
        Catat tangkapan cukup lewat chat atau suara
      </h1>
      <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-600">
        Ceritakan jenis ikan, berat, grade, dan kondisi es. Avisa akan membaca ulang data dalam
        kartu koreksi sebelum disimpan ke papan stok.
      </p>

      <div className="mt-7 grid w-full gap-2.5 text-left sm:grid-cols-2">
        {PROMPT_CHIPS.map((chip: PromptChip) => {
          const Icon = CHIP_ICON[chip.icon];
          return (
            <button
              key={chip.id}
              type="button"
              disabled={disabled}
              onClick={() => onPickPrompt(chip.prompt)}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3.5 transition hover:border-ocean-300 hover:bg-ocean-50/60 disabled:opacity-60"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-ocean-600 shadow-xs ring-1 ring-ocean-100">
                  <Icon className="h-4 w-4" />
                </span>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ocean-600" />
              </div>
              <div className="mt-3">
                <p className="text-sm font-semibold text-ocean-900">{chip.label}</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">“{chip.prompt}”</p>
                <p className="mt-2 text-[10px] font-bold uppercase tracking-wider text-lagoon-teal">
                  {chip.hint}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
