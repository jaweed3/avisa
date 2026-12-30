import { Mic } from "lucide-react";
import type { ChangeEvent } from "react";

interface IntakeInputCardProps {
  text: string;
  busy: boolean;
  onTextChange: (value: string) => void;
  onParseText: () => void;
  onAudioUpload: (event: ChangeEvent<HTMLInputElement>) => void;
}

export function IntakeInputCard({
  text,
  busy,
  onTextChange,
  onParseText,
  onAudioUpload,
}: IntakeInputCardProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <label htmlFor="intake-text" className="block text-sm font-medium text-slate-800">
        Catatan Pelelang
      </label>
      <textarea
        id="intake-text"
        rows={3}
        value={text}
        onChange={(e) => onTextChange(e.target.value)}
        placeholder="Contoh: tongkol 120 kilo grade A, cakalang 45 kilo grade B, es aman"
        className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
      />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={busy || !text.trim()}
          onClick={onParseText}
          className="rounded-lg bg-ocean-600 px-4 py-2 text-sm font-medium text-white hover:bg-ocean-700 disabled:opacity-60"
        >
          {busy ? "Memproses..." : "Ekstrak Data Batch"}
        </button>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          <Mic className="h-4 w-4 text-ocean-600" />
          Unggah Audio (Whisper)
          <input type="file" accept="audio/*" onChange={onAudioUpload} className="hidden" />
        </label>
      </div>
    </div>
  );
}
