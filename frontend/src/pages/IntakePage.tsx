import { useState, type ChangeEvent } from "react";
import { useNavigate } from "react-router";
import { BatchCorrectionPanel } from "../components/intake/BatchCorrectionPanel";
import { IntakeInputCard } from "../components/intake/IntakeInputCard";
import { AlertBanner } from "../components/ui/AlertBanner";
import { PageHeader } from "../components/ui/PageHeader";
import { api, extractApiError, unwrap } from "../lib/api";
import type { ApiEnvelope, BatchInput, IntakeData } from "../types/api";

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

  const applyIntakeResult = (data: IntakeData) => {
    if (data.text) setText(data.text);
    setDrafts(data.batches);
    setSource(data.source);
    setWarnings(data.warnings);
  };

  const handleParseText = async () => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api.post<ApiEnvelope<IntakeData>>("/api/batches/intake", { text });
      applyIntakeResult(unwrap(res));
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
      applyIntakeResult(unwrap(res));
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
        ...(item.photos && item.photos.length > 0 ? { photos: item.photos } : {}),
        ...(item.origin_label?.trim() ? { origin_label: item.origin_label.trim() } : {}),
        ...(item.condition_note?.trim() ? { condition_note: item.condition_note.trim() } : {}),
      }));
      await api.post("/api/batches", { batches: cleaned });
      setSuccess(`${cleaned.length} batch berhasil dikonfirmasi dan masuk papan stok.`);
      setDrafts([]);
      setTimeout(() => void navigate("/tpi/allocations"), 700);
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

      <IntakeInputCard
        text={text}
        busy={busy}
        onTextChange={setText}
        onParseText={() => void handleParseText()}
        onAudioUpload={(e) => void handleAudioUpload(e)}
      />

      {drafts.length > 0 && (
        <BatchCorrectionPanel
          drafts={drafts}
          source={source}
          warnings={warnings}
          busy={busy}
          onAddRow={() =>
            setDrafts((prev) => [...prev, { species: "", kg: 10, grade: "A", ice: "aman" }])
          }
          onRemoveRow={(idx) => setDrafts((prev) => prev.filter((_, i) => i !== idx))}
          onUpdateRow={updateDraft}
          onConfirm={() => void handleConfirm()}
        />
      )}
    </div>
  );
}
