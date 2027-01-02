import { ArrowUp, ImagePlus, Loader2, Mic, Square, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { AudioWaveformBar } from "./AudioWaveformBar";

interface IntakeComposerProps {
  value: string;
  busy: boolean;
  uploadingAudio: boolean;
  uploadingImage: boolean;
  onChange: (value: string) => void;
  onSend: () => void;
  onRecordedAudio: (file: File) => void;
  onPickedImage: (file: File) => void;
  onRecordingChange?: (recording: boolean) => void;
}

const MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/ogg",
  "audio/mp4",
] as const;

function pickRecorderMime(): string | undefined {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return undefined;
  }
  return MIME_CANDIDATES.find((mime) => MediaRecorder.isTypeSupported(mime));
}

function extForMime(baseMime: string): string {
  if (baseMime.includes("ogg")) return "ogg";
  if (baseMime.includes("mp4")) return "m4a";
  if (baseMime.includes("wav")) return "wav";
  return "webm";
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function IntakeComposer({
  value,
  busy,
  uploadingAudio,
  uploadingImage,
  onChange,
  onSend,
  onRecordedAudio,
  onPickedImage,
  onRecordingChange,
}: IntakeComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const discardRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const [recording, setRecording] = useState(false);
  const [activeStream, setActiveStream] = useState<MediaStream | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [value]);

  const cleanupMedia = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    recorderRef.current = null;
    chunksRef.current = [];
    setActiveStream(null);
    setRecording(false);
    setElapsedSec(0);
    onRecordingChange?.(false);
  };

  useEffect(() => {
    return () => {
      discardRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) track.stop();
      }
    };
  }, []);

  const startRecording = async () => {
    if (busy || recording) return;
    setMicError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setMicError(
        "Browser ini tidak mendukung perekaman suara langsung. Silakan ketik catatan tangkapan.",
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = pickRecorderMime();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      streamRef.current = stream;
      recorderRef.current = recorder;
      chunksRef.current = [];
      discardRef.current = false;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const shouldDiscard = discardRef.current;
        const rawMime = recorder.mimeType || preferredMime || "audio/webm";
        const baseMime = rawMime.split(";")[0]?.trim().toLowerCase() || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: baseMime });
        cleanupMedia();
        if (shouldDiscard || blob.size === 0) return;
        const fileName = `rekaman-tpi-${new Date().toISOString().slice(11, 19).replace(/:/g, "")}.${extForMime(baseMime)}`;
        const file = new File([blob], fileName, { type: baseMime });
        onRecordedAudio(file);
      };

      recorder.start();
      setActiveStream(stream);
      setRecording(true);
      setElapsedSec(0);
      onRecordingChange?.(true);
      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      cleanupMedia();
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setMicError(
          "Izin mikrofon ditolak. Aktifkan izin mikrofon di browser atau ketik catatan tangkapan.",
        );
      } else if (name === "NotFoundError") {
        setMicError("Mikrofon tidak terdeteksi di perangkat ini. Silakan ketik catatan tangkapan.");
      } else {
        setMicError(
          "Gagal memulai perekaman suara. Pastikan mikrofon tersedia atau ketik catatan tangkapan.",
        );
      }
    }
  };

  const stopRecording = (discard: boolean) => {
    discardRef.current = discard;
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    } else {
      cleanupMedia();
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!busy && !recording && value.trim()) onSend();
    }
  };

  return (
    <div className="shrink-0 border-t border-slate-200/80 bg-white/95 px-3 py-3 backdrop-blur-sm sm:px-5 sm:py-3.5">
      <div className="mx-auto max-w-3xl">
        {micError && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <span>{micError}</span>
            <button
              type="button"
              onClick={() => setMicError(null)}
              aria-label="Tutup peringatan mikrofon"
              className="rounded p-0.5 text-amber-700 hover:bg-amber-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {recording ? (
          <div className="flex items-center gap-2.5 rounded-2xl border border-ocean-600/80 bg-gradient-to-r from-ocean-700 to-ocean-600 px-3 py-2 shadow-md shadow-ocean-700/20 sm:gap-3 sm:px-3.5">
            <div className="flex shrink-0 items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.85)]" />
              <span className="font-mono text-xs font-semibold tabular-nums text-sky-100">
                {formatDuration(elapsedSec)}
              </span>
            </div>

            <div className="min-w-0 flex-1 overflow-hidden">
              <AudioWaveformBar stream={activeStream} tone="dark" className="block h-9 w-full" />
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => stopRecording(true)}
                aria-label="Batal rekam"
                className="inline-flex h-8 items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-2 text-xs font-semibold text-sky-100 transition-colors hover:bg-white/20 sm:px-2.5"
              >
                <X className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Batal</span>
              </button>
              <button
                type="button"
                onClick={() => stopRecording(false)}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-rose-500 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-rose-600 sm:px-3"
              >
                <Square className="h-3 w-3 fill-current" />
                <span className="sm:hidden">Stop</span>
                <span className="hidden sm:inline">Stop &amp; Ekstrak</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-end gap-2 rounded-2xl border border-ocean-200/80 bg-slate-50/70 p-2 shadow-xs transition focus-within:border-ocean-600 focus-within:bg-white focus-within:ring-4 focus-within:ring-ocean-100/70">
            <input
              ref={imageInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) onPickedImage(file);
              }}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => imageInputRef.current?.click()}
              title="Unggah foto nota timbangan (OCR)"
              aria-label="Unggah foto nota timbangan"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-ocean-700 transition hover:border-ocean-300 hover:bg-ocean-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {uploadingImage ? (
                <Loader2 className="h-4.5 w-4.5 animate-spin text-lagoon-teal" />
              ) : (
                <ImagePlus className="h-4.5 w-4.5" />
              )}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void startRecording()}
              title="Rekam suara langsung (mikrofon)"
              aria-label="Rekam suara langsung"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-ocean-700 transition hover:border-ocean-300 hover:bg-ocean-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {uploadingAudio ? (
                <Loader2 className="h-4.5 w-4.5 animate-spin text-lagoon-teal" />
              ) : (
                <Mic className="h-4.5 w-4.5" />
              )}
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              lang="id"
              spellCheck={false}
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
        )}

        <p className="mt-2 text-center text-[11px] text-slate-400">
          Ikon gambar untuk foto nota (OCR) · ikon mikrofon rekam suara · Enter kirim
        </p>
      </div>
    </div>
  );
}
