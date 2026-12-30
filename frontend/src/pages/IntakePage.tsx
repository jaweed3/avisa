import { Check, Mic, Plus, Trash2 } from "lucide-react";
import { useState, type ChangeEvent } from "react";
import { useNavigate } from "react-router";
import { AlertBanner } from "../components/ui/AlertBanner";
import { PageHeader } from "../components/ui/PageHeader";
import { StatusBadge } from "../components/ui/StatusBadge";
import { api, extractApiError, unwrap } from "../lib/api";
import type { ApiEnvelope, BatchInput, Grade, Ice, IntakeData } from "../types/api";

const DEMO_PROMPT = "tongkol 120 kilo grade A, cakalang 45 kilo grade B, es aman";

export function IntakePage() {
  const [text, setText] = useState(DEMO_PROMPT);
  const [drafts, setDrafts] = useState<BatchInput[]>([]);
  const [source, setSource] = useState<"llm" | "fallback" | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const handleParseText = async () => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api.post<ApiEnvelope<IntakeData>>("/api/batches/intake", { text });
      const data = unwrap(res);
      setDrafts(data.batches);
      setSource(data.source);
      setWarnings(data.warnings);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAudioUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await api.post<ApiEnvelope<IntakeData>>("/api/batches/intake-audio", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const data = unwrap(res);
      if (data.text) setText(data.text);
      setDrafts(data.batches);
      setSource(data.source);
      setWarnings(data.warnings);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  };

  const updateDraft = <K extends keyof BatchInput>(idx: number, key: K, value: BatchInput[K]) => {
    setDrafts((prev) => prev.map((item, i) => (i === idx ? { ...item, [key]: value } : item)));
  };

  const handleConfirm = async () => {
    if (drafts.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const cleaned = drafts.map((item) => ({
        species: item.species.trim(),
        kg: Number(item.kg),
        grade: item.grade,
        ice: item.ice,
        ...(item.ask_price_per_kg ? { ask_price_per_kg: Number(item.ask_price_per_kg) } : {}),
      }));
      await api.post("/api/batches", { batches: cleaned });
      setSuccess(`${cleaned.length} batch berhasil dikonfirmasi dan masuk papan stok.`);
      setDrafts([]);
      setTimeout(() => void navigate("/allocations"), 700);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Catat Tangkapan (Suara / Teks)"
        description="Agen mengekstrak jenis ikan, berat, grade, dan kondisi es. Periksa dan koreksi sebelum dikonfirmasi."
      />

      {error && <AlertBanner tone="error" message={error} onClose={() => setError(null)} />}
      {success && <AlertBanner tone="success" message={success} />}

      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <label htmlFor="intake-text" className="block text-sm font-medium text-slate-800">
          Catatan Pelelang
        </label>
        <textarea
          id="intake-text"
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Contoh: tongkol 120 kilo grade A, cakalang 45 kilo grade B, es aman"
          className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
        />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={busy || !text.trim()}
            onClick={() => void handleParseText()}
            className="rounded-lg bg-ocean-600 px-4 py-2 text-sm font-medium text-white hover:bg-ocean-700 disabled:opacity-60"
          >
            {busy ? "Memproses..." : "Ekstrak Data Batch"}
          </button>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            <Mic className="h-4 w-4 text-ocean-600" />
            Unggah Audio (Whisper)
            <input
              type="file"
              accept="audio/*"
              onChange={(e) => void handleAudioUpload(e)}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {drafts.length > 0 && (
        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">Layar Koreksi & Konfirmasi</h2>
              {source && (
                <StatusBadge
                  value={source}
                  label={source === "llm" ? "Ekstraksi AI (LLM)" : "Fallback deterministik"}
                />
              )}
            </div>
            <button
              type="button"
              onClick={() =>
                setDrafts((prev) => [...prev, { species: "", kg: 10, grade: "A", ice: "aman" }])
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Baris
            </button>
          </div>

          {warnings.length > 0 && (
            <AlertBanner tone="warning" message={`Catatan parser: ${warnings.join(" | ")}`} />
          )}

          <div className="space-y-3">
            {drafts.map((item, idx) => (
              <div
                key={idx}
                className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-6"
              >
                <div className="sm:col-span-2">
                  <label className="text-xs font-medium text-slate-600">Jenis Ikan</label>
                  <input
                    type="text"
                    value={item.species}
                    onChange={(e) => updateDraft(idx, "species", e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600">Berat (kg)</label>
                  <input
                    type="number"
                    min={1}
                    step="0.5"
                    value={item.kg}
                    onChange={(e) => updateDraft(idx, "kg", Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600">Grade</label>
                  <select
                    value={item.grade}
                    onChange={(e) => updateDraft(idx, "grade", e.target.value as Grade)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    <option value="A">Grade A</option>
                    <option value="B">Grade B</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600">Kondisi Es</label>
                  <select
                    value={item.ice}
                    onChange={(e) => updateDraft(idx, "ice", e.target.value as Ice)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    <option value="aman">Aman</option>
                    <option value="menipis">Menipis</option>
                    <option value="habis">Habis</option>
                  </select>
                </div>
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <label className="text-xs font-medium text-slate-600">Harga Minta</label>
                    <input
                      type="number"
                      min={0}
                      placeholder="Opsional"
                      value={item.ask_price_per_kg ?? ""}
                      onChange={(e) =>
                        updateDraft(
                          idx,
                          "ask_price_per_kg",
                          e.target.value ? Number(e.target.value) : undefined,
                        )
                      }
                      className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrafts((prev) => prev.filter((_, i) => i !== idx))}
                    className="rounded-md border border-rose-200 p-2 text-rose-600 hover:bg-rose-50"
                    aria-label="Hapus baris"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 flex justify-end">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConfirm()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <Check className="h-4 w-4" />
              Konfirmasi & Simpan Batch
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
