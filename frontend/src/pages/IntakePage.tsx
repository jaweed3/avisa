import { ArrowRight, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Link } from "react-router";
import { IntakeComposer } from "../components/intake/IntakeComposer";
import { IntakeMessageBubble, IntakeTypingBubble } from "../components/intake/IntakeMessageBubble";
import { IntakeWelcome } from "../components/intake/IntakeWelcome";
import {
  createMessageId,
  type IntakeChatMessage,
  type SavedIntakeBatch,
} from "../components/intake/types";
import { DeleteBatchDialog } from "../components/stock/StockActionDialogs";
import { StatusBadge } from "../components/ui/StatusBadge";
import { api, extractApiError, unwrap } from "../lib/api";
import { getDeleteWindowSecondsLeft } from "../lib/batchDeleteWindow";
import { USE_MOCK } from "../lib/env";
import { formatKg, shortCode } from "../lib/format";
import { useBoardStore } from "../stores/board.store";
import type { ApiEnvelope, BatchInput, BatchRecord, IntakeData } from "../types/api";

export function IntakePage() {
  const { health, loadHealth, deleteBatch } = useBoardStore();
  const [messages, setMessages] = useState<IntakeChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [thinkingLabel, setThinkingLabel] = useState("Mengekstrak data tangkapan...");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [pendingDelete, setPendingDelete] = useState<{
    messageId: string;
    batch: SavedIntakeBatch;
  } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  useEffect(() => {
    const checkActive = (ts: number) =>
      messages.some(
        (m) =>
          m.role === "assistant" &&
          m.kind === "saved" &&
          (m.savedBatches ?? []).some(
            (b) => !b.deleted && getDeleteWindowSecondsLeft(b.created_at, ts) > 0,
          ),
      ) ||
      Boolean(pendingDelete && getDeleteWindowSecondsLeft(pendingDelete.batch.created_at, ts) > 0);

    if (!checkActive(Date.now())) return;
    const timer = window.setInterval(() => {
      const next = Date.now();
      setNowMs(next);
      if (!checkActive(next)) {
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [messages, pendingDelete]);

  const appendExtractionReply = (data: IntakeData) => {
    const totalKg = data.batches.reduce((sum, b) => sum + (Number(b.kg) || 0), 0);
    const reply: IntakeChatMessage = {
      id: createMessageId("ai"),
      role: "assistant",
      kind: "draft",
      text:
        data.batches.length > 0
          ? `Saya menemukan ${data.batches.length} batch tangkapan (total ${formatKg(totalKg)}). Periksa kembali angka, grade, dan kondisi es di bawah sebelum disimpan.`
          : "Belum ada batch yang terbaca jelas. Coba tambahkan jenis ikan dan berat dalam kg.",
      source: data.source,
      warnings: data.warnings,
      batches: data.batches,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, reply]);
  };

  const sendText = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || busy) return;
    setInput("");
    setMessages((prev) => [
      ...prev,
      {
        id: createMessageId("user"),
        role: "user",
        text: trimmed,
        timestamp: new Date().toISOString(),
      },
    ]);
    setThinkingLabel("Mengekstrak jenis ikan, berat, grade, dan kondisi es...");
    setBusy(true);
    try {
      const res = await api.post<ApiEnvelope<IntakeData>>("/api/batches/intake", { text: trimmed });
      appendExtractionReply(unwrap(res));
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId("err"),
          role: "assistant",
          kind: "error",
          text: extractApiError(err),
          retryText: trimmed,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handleAudioUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || busy) return;
    event.target.value = "";
    setUploadingAudio(true);
    setBusy(true);
    setThinkingLabel(`Mentranskripsi ${file.name} dengan Whisper...`);
    setMessages((prev) => [
      ...prev,
      {
        id: createMessageId("user"),
        role: "user",
        text: "Rekaman suara dikirim untuk diekstrak menjadi batch tangkapan.",
        audioFileName: file.name,
        timestamp: new Date().toISOString(),
      },
    ]);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await api.post<ApiEnvelope<IntakeData>>("/api/batches/intake-audio", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const data = unwrap(res);
      if (data.text) {
        setMessages((prev) =>
          prev.map((m, i) =>
            i === prev.length - 1 && m.role === "user" ? { ...m, text: `“${data.text}”` } : m,
          ),
        );
      }
      appendExtractionReply(data);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId("err"),
          role: "assistant",
          kind: "error",
          text: extractApiError(err),
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setUploadingAudio(false);
      setBusy(false);
    }
  };

  const handleAddRow = (messageId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId && m.role === "assistant" && m.kind === "draft"
          ? {
              ...m,
              batches: [...m.batches, { species: "", kg: 10, grade: "A", ice: "aman" }],
            }
          : m,
      ),
    );
  };

  const handleRemoveRow = (messageId: string, idx: number) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId && m.role === "assistant" && m.kind === "draft"
          ? { ...m, batches: m.batches.filter((_, i) => i !== idx) }
          : m,
      ),
    );
  };

  const handleUpdateRow = <K extends keyof BatchInput>(
    messageId: string,
    idx: number,
    key: K,
    value: BatchInput[K],
  ) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId && m.role === "assistant" && m.kind === "draft"
          ? {
              ...m,
              batches: m.batches.map((item, i) => (i === idx ? { ...item, [key]: value } : item)),
            }
          : m,
      ),
    );
  };

  const handleConfirm = async (messageId: string) => {
    const target = messages.find(
      (m) => m.id === messageId && m.role === "assistant" && m.kind === "draft",
    );
    if (!target || target.role !== "assistant" || target.kind !== "draft") return;
    if (target.batches.length === 0) return;

    setBusy(true);
    setThinkingLabel("Menyimpan batch ke papan stok...");
    try {
      const cleaned = target.batches.map((item) => ({
        species: item.species.trim(),
        kg: Number(item.kg),
        grade: item.grade,
        ice: item.ice,
        ...(item.ask_price_per_kg ? { ask_price_per_kg: Number(item.ask_price_per_kg) } : {}),
        ...(item.photos && item.photos.length > 0 ? { photos: item.photos } : {}),
        ...(item.origin_label?.trim() ? { origin_label: item.origin_label.trim() } : {}),
        ...(item.condition_note?.trim() ? { condition_note: item.condition_note.trim() } : {}),
      }));
      const totalKg = cleaned.reduce((sum, b) => sum + b.kg, 0);
      const res = await api.post<ApiEnvelope<{ items: BatchRecord[] }>>("/api/batches", {
        batches: cleaned,
      });
      const createdItems = unwrap(res)?.items;
      const savedBatches: SavedIntakeBatch[] = Array.isArray(createdItems)
        ? createdItems.map((item) => ({
            id: item.id,
            species: item.species,
            kg: item.kg,
            grade: item.grade,
            created_at: item.created_at,
          }))
        : [];
      setNowMs(Date.now());
      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === messageId && m.role === "assistant" && m.kind === "draft"
            ? {
                ...m,
                kind: "saved" as const,
                savedCount: cleaned.length,
                savedKg: totalKg,
                savedBatches,
              }
            : m,
        ),
        {
          id: createMessageId("saved"),
          role: "assistant",
          kind: "saved-followup",
          text: `${cleaned.length} batch (${formatKg(totalKg)}) berhasil disimpan ke papan stok hari ini. Jika ada salah input, setiap batch masih bisa dihapus selama 1 menit pertama.`,
          savedCount: cleaned.length,
          savedKg: totalKg,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId("err"),
          role: "assistant",
          kind: "error",
          text: extractApiError(err),
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteSaved = async () => {
    if (!pendingDelete) return;
    if (getDeleteWindowSecondsLeft(pendingDelete.batch.created_at, Date.now()) <= 0) {
      setNowMs(Date.now());
      setPendingDelete(null);
      return;
    }
    setBusy(true);
    try {
      await deleteBatch(pendingDelete.batch.id);
      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === pendingDelete.messageId && m.role === "assistant" && m.kind === "saved"
            ? {
                ...m,
                savedBatches: (m.savedBatches ?? []).map((b) =>
                  b.id === pendingDelete.batch.id ? { ...b, deleted: true } : b,
                ),
              }
            : m,
        ),
        {
          id: createMessageId("del"),
          role: "assistant",
          kind: "saved-followup",
          text: `Batch ${pendingDelete.batch.species} (${shortCode(pendingDelete.batch.id)}) seberat ${formatKg(pendingDelete.batch.kg)} telah dihapus dari papan stok.`,
          timestamp: new Date().toISOString(),
        },
      ]);
      setPendingDelete(null);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId("err"),
          role: "assistant",
          kind: "error",
          text: extractApiError(err),
          timestamp: new Date().toISOString(),
        },
      ]);
      setPendingDelete(null);
    } finally {
      setBusy(false);
    }
  };

  const statusBadgeValue = USE_MOCK ? "fallback" : health?.llm ? "llm" : "fallback";
  const statusBadgeLabel = USE_MOCK
    ? "Simulasi Mock"
    : health?.llm
      ? "AI Aktif"
      : "Fallback Deterministik";

  return (
    <div className="flex h-[calc(100dvh-7.5rem)] min-h-[540px] flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-[0_6px_28px_-14px_rgba(4,26,54,0.18)]">
      {/* Workspace header */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-gradient-to-r from-ocean-50/60 via-white to-white px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-ocean-600 to-lagoon-teal shadow-xs">
            <img
              src="/assets/logos/png/logo-avisa-dark-bg.png"
              alt="Logo Avisa"
              className="h-5 w-5 object-contain"
            />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate font-display text-sm font-bold text-ocean-900 sm:text-base">
                Asisten Pencatatan Avisa
              </p>
              <StatusBadge value={statusBadgeValue} label={statusBadgeLabel} />
            </div>
            <p className="truncate text-xs text-slate-500">
              Ekstraksi batch tangkapan suara atau teks dengan konfirmasi ulang
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {messages.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setMessages([])}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Sesi Baru
            </button>
          )}
          <Link
            to="/tpi/dashboard"
            className="hidden items-center gap-1 rounded-xl border border-ocean-200 bg-ocean-50 px-3 py-1.5 text-xs font-semibold text-ocean-800 transition hover:bg-ocean-100 sm:inline-flex"
          >
            Stok Hari Ini
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </header>

      {/* Scrollable conversation thread */}
      <div className="flex-1 overflow-y-auto bg-gradient-to-b from-slate-50/40 to-white px-3 py-5 sm:px-6">
        {messages.length === 0 && !busy ? (
          <IntakeWelcome disabled={busy} onPickPrompt={(p) => void sendText(p)} />
        ) : (
          <div className="mx-auto max-w-3xl space-y-5">
            {messages.map((msg) => (
              <IntakeMessageBubble
                key={msg.id}
                message={msg}
                busy={busy}
                nowMs={nowMs}
                onAddRow={handleAddRow}
                onRemoveRow={handleRemoveRow}
                onUpdateRow={handleUpdateRow}
                onConfirm={(id) => void handleConfirm(id)}
                onRetry={(text) => void sendText(text)}
                onRequestDeleteSaved={(messageId, batch) => {
                  setNowMs(Date.now());
                  setPendingDelete({ messageId, batch });
                }}
              />
            ))}
            {busy && <IntakeTypingBubble label={thinkingLabel} />}
            <div ref={endRef} />
          </div>
        )}
      </div>

      {/* Sticky composer */}
      <IntakeComposer
        value={input}
        busy={busy}
        uploadingAudio={uploadingAudio}
        onChange={setInput}
        onSend={() => void sendText(input)}
        onAudioUpload={(e) => void handleAudioUpload(e)}
      />

      {pendingDelete && (
        <DeleteBatchDialog
          target={pendingDelete.batch}
          nowMs={nowMs}
          busy={busy}
          onClose={() => setPendingDelete(null)}
          onConfirm={() => void handleConfirmDeleteSaved()}
        />
      )}
    </div>
  );
}
