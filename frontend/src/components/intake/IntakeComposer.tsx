import { ArrowUp, Loader2, Mic } from "lucide-react";
import { useEffect, useRef, type ChangeEvent, type KeyboardEvent } from "react";

interface IntakeComposerProps {
  value: string;
  busy: boolean;
  uploadingAudio: boolean;
  onChange: (value: string) => void;
  onSend: () => void;
  onAudioUpload: (event: ChangeEvent<HTMLInputElement>) => void;
}

export function IntakeComposer({
  value,
  busy,
  uploadingAudio,
  onChange,
  onSend,
  onAudioUpload,
}: IntakeComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [value]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!busy && value.trim()) onSend();
    }
  };

  return (
    <div className="shrink-0 border-t border-slate-200/80 bg-white/95 px-3 py-3 backdrop-blur-sm sm:px-5 sm:py-3.5">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-end gap-2 rounded-2xl border border-ocean-200/80 bg-slate-50/70 p-2 shadow-xs transition focus-within:border-ocean-600 focus-within:bg-white focus-within:ring-4 focus-within:ring-ocean-100/70">
          <label
            title="Unggah rekaman suara (Whisper STT)"
            aria-label="Unggah rekaman suara"
            className={`flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-ocean-700 transition hover:border-ocean-300 hover:bg-ocean-50 ${
              busy ? "pointer-events-none opacity-60" : ""
            }`}
          >
            {uploadingAudio ? (
              <Loader2 className="h-4.5 w-4.5 animate-spin text-lagoon-teal" />
            ) : (
              <Mic className="h-4.5 w-4.5" />
            )}
            <input
              type="file"
              accept="audio/*"
              disabled={busy}
              onChange={onAudioUpload}
              className="hidden"
            />
          </label>

          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            disabled={busy}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Tulis catatan tangkapan..."
            className={`max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-1 py-2 text-sm text-slate-900 placeholder:truncate placeholder:text-slate-400 focus:outline-none disabled:opacity-60 ${
              value ? "overflow-y-auto" : "overflow-y-hidden"
            }`}
          />

          <button
            type="button"
            disabled={busy || !value.trim()}
            onClick={onSend}
            aria-label="Kirim catatan tangkapan"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-ocean-600 to-lagoon-teal text-white shadow-sm transition hover:brightness-105 disabled:from-slate-200 disabled:to-slate-200 disabled:text-slate-400 disabled:shadow-none"
          >
            {busy && !uploadingAudio ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowUp className="h-4.5 w-4.5" />
            )}
          </button>
        </div>

        <p className="mt-2 text-center text-[11px] text-slate-400">
          Enter untuk kirim · Shift+Enter baris baru · Angka selalu dikonfirmasi sebelum masuk stok
        </p>
      </div>
    </div>
  );
}
