import { Bot, Info, RefreshCw, Wrench } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  ApproveAllocationDialog,
  CompleteAllocationDialog,
  DeleteDraftDialog,
} from "../components/allocations/AllocationActionDialogs";
import { AllocationCard, type LineEditMap } from "../components/allocations/AllocationCard";
import { BatchSelectorCard } from "../components/allocations/BatchSelectorCard";
import { ManualAllocationBuilder } from "../components/allocations/ManualAllocationBuilder";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { StatCard } from "../components/ui/StatCard";
import { extractApiError } from "../lib/api";
import { USE_MOCK } from "../lib/env";
import { formatKg, formatRupiah, shortCode } from "../lib/format";
import { useBoardStore, type ManualAllocationLineInput } from "../stores/board.store";
import type { AllocationDetail } from "../types/api";

type AllocationFilter = "all" | "draft" | "approved" | "done";
type PlannerMode = "auto" | "manual";

const FILTER_LABELS: Array<{ key: AllocationFilter; label: string }> = [
  { key: "all", label: "Semua" },
  { key: "draft", label: "Draft" },
  { key: "approved", label: "Disetujui" },
  { key: "done", label: "Selesai" },
];

export function AllocationsPage() {
  const {
    allocations,
    supply,
    partners,
    demands,
    health,
    loading,
    error,
    loadAllocations,
    planAllocation,
    createManualAllocation,
    reviseAllocationLines,
    approveAllocation,
    completeAllocation,
    deleteDraftAllocation,
    clearError,
  } = useBoardStore();

  const [mode, setMode] = useState<PlannerMode>("auto");
  const [filter, setFilter] = useState<AllocationFilter>("all");
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [editingAllocId, setEditingAllocId] = useState<string | null>(null);
  const [lineEdits, setLineEdits] = useState<LineEditMap>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [approveTarget, setApproveTarget] = useState<AllocationDetail | null>(null);
  const [completeTarget, setCompleteTarget] = useState<AllocationDetail | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AllocationDetail | null>(null);
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    message: string;
    suggestManual?: boolean;
  } | null>(null);

  useEffect(() => {
    void loadAllocations();
  }, [loadAllocations]);

  const unallocated = useMemo(
    () => supply.filter((item) => item.remaining_kg > 0 && item.batch.status !== "expired"),
    [supply],
  );
  const expiredUnallocatedCount = useMemo(
    () => supply.filter((item) => item.remaining_kg > 0 && item.batch.status === "expired").length,
    [supply],
  );

  const filteredAllocations = useMemo(
    () => (filter === "all" ? allocations : allocations.filter((a) => a.status === filter)),
    [allocations, filter],
  );

  const readyKg = unallocated.reduce((sum, i) => sum + i.remaining_kg, 0);
  const drafts = allocations.filter((a) => a.status === "draft");
  const draftValue = drafts.reduce(
    (sum, a) => sum + a.items.reduce((s, l) => s + Math.round(l.kg * l.price_per_kg), 0),
    0,
  );
  const approvedOrDoneCount = allocations.filter((a) => a.status !== "draft").length;

  const toggleBatch = (batchId: string) => {
    setSelectedBatchIds((prev) =>
      prev.includes(batchId) ? prev.filter((id) => id !== batchId) : [...prev, batchId],
    );
  };

  const handleSelectUrgent = () => {
    const ids = unallocated
      .filter((i) => i.urgency === "kritis" || i.urgency === "segera")
      .map((i) => i.batch.id);
    setSelectedBatchIds(ids);
  };

  const handlePlan = async () => {
    if (selectedBatchIds.length === 0) return;
    setBusyId("plan");
    setNotice(null);
    try {
      const created = await planAllocation(selectedBatchIds);
      setSelectedBatchIds([]);
      setFilter("all");
      if (created && created.items.length === 0) {
        setNotice({
          tone: "error",
          message:
            "Planner otomatis tidak menemukan mitra dengan sisa kapasitas cocok. Hapus draft kosong atau gunakan Susun Manual.",
          suggestManual: true,
        });
      } else {
        setNotice({
          tone: "success",
          message:
            "Rencana alokasi draft disusun & stok sementara direservasi. Tinjau alasan/harga, lalu setujui Approval Gate.",
        });
      }
    } catch (err) {
      setNotice({
        tone: "error",
        message: extractApiError(err),
        suggestManual: true,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateManual = async (items: ManualAllocationLineInput[]) => {
    setBusyId("manual");
    setNotice(null);
    try {
      const created = await createManualAllocation(items);
      setFilter("all");
      setNotice({
        tone: "success",
        message: `Draft manual ${created ? shortCode(created.id) : ""} berhasil disimpan & stok direservasi. Tinjau lalu setujui Approval Gate.`,
      });
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setBusyId(null);
    }
  };

  const startEdit = (allocationId: string) => {
    const alloc = allocations.find((a) => a.id === allocationId);
    if (!alloc) return;
    const initial: LineEditMap = {};
    for (const line of alloc.items) {
      initial[line.id] = { kg: String(line.kg), price_per_kg: String(line.price_per_kg) };
    }
    setLineEdits(initial);
    setEditingAllocId(allocationId);
  };

  const changeLineEdit = (lineId: string, field: "kg" | "price_per_kg", value: string) => {
    setLineEdits((prev) => {
      const current = prev[lineId] ?? { kg: "", price_per_kg: "" };
      return { ...prev, [lineId]: { ...current, [field]: value } };
    });
  };

  const handleSaveRevision = async (allocationId: string) => {
    const alloc = allocations.find((a) => a.id === allocationId);
    if (!alloc) return;
    setBusyId(`revise:${allocationId}`);
    setNotice(null);
    try {
      const items = alloc.items.map((line) => {
        const draft = lineEdits[line.id];
        return {
          line_id: line.id,
          kg: Number(draft?.kg ?? line.kg),
          price_per_kg: Math.round(Number(draft?.price_per_kg ?? line.price_per_kg)),
        };
      });
      await reviseAllocationLines(allocationId, items);
      setEditingAllocId(null);
      setNotice({ tone: "success", message: "Revisi draft rencana alokasi berhasil disimpan." });
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmApprove = async () => {
    if (!approveTarget) return;
    setBusyId(approveTarget.id);
    setNotice(null);
    try {
      await approveAllocation(approveTarget.id);
      setNotice({
        tone: "success",
        message: `Approval Gate dibuka untuk ${shortCode(approveTarget.id)}: penawaran resmi diterbitkan ke mitra terkait.`,
      });
      setApproveTarget(null);
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmComplete = async () => {
    if (!completeTarget) return;
    setBusyId(`complete:${completeTarget.id}`);
    setNotice(null);
    try {
      await completeAllocation(completeTarget.id);
      setNotice({
        tone: "success",
        message: `Rencana alokasi ${shortCode(completeTarget.id)} ditandai selesai.`,
      });
      setCompleteTarget(null);
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(`delete:${deleteTarget.id}`);
    setNotice(null);
    try {
      await deleteDraftAllocation(deleteTarget.id);
      if (editingAllocId === deleteTarget.id) setEditingAllocId(null);
      setNotice({
        tone: "success",
        message: `Draft ${shortCode(deleteTarget.id)} dihapus & stok dikembalikan ke daftar siap alokasi.`,
      });
      setDeleteTarget(null);
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setBusyId(null);
    }
  };

  const aiOfflineNotice = !USE_MOCK && health?.llm === false;

  return (
    <div>
      <PageHeader
        title="Rencana Alokasi & Approval Gate"
        description="Susun draft otomatis atau manual saat AI offline, periksa alasan & selisih harga vs tengkulak, lalu setujui pengiriman penawaran."
        actions={
          <button
            type="button"
            onClick={() => void loadAllocations()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Muat ulang
          </button>
        }
      />

      {error && <AlertBanner tone="error" message={error} onClose={clearError} />}
      {notice && (
        <div className="mb-4 space-y-2">
          <AlertBanner
            tone={notice.tone}
            message={notice.message}
            onClose={() => setNotice(null)}
          />
          {notice.suggestManual && mode !== "manual" && (
            <button
              type="button"
              onClick={() => {
                setMode("manual");
                setNotice(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-ocean-200 bg-ocean-50 px-3 py-1.5 text-xs font-semibold text-ocean-800 transition hover:bg-ocean-100"
            >
              <Wrench className="h-3.5 w-3.5" />
              Beralih ke Susun Manual
            </button>
          )}
        </div>
      )}

      {aiOfflineNotice && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <p className="flex items-center gap-2">
            <Info className="h-4 w-4 shrink-0 text-amber-700" />
            <span>
              <strong>Layanan AI sedang offline.</strong> Penyusun otomatis tetap memakai aturan
              deterministik, atau Anda bisa memakai tab <strong>Susun Manual</strong>.
            </span>
          </p>
          {mode !== "manual" && (
            <button
              type="button"
              onClick={() => setMode("manual")}
              className="whitespace-nowrap rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
            >
              Pakai Manual
            </button>
          )}
        </div>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Stok Siap Alokasi"
          value={formatKg(readyKg)}
          hint={`${unallocated.length} batch aktif (non-expired)`}
          tone="accent"
        />
        <StatCard
          label="Draft Menunggu"
          value={String(drafts.length)}
          hint={
            drafts.length > 0 ? "Menunggu tinjauan Approval Gate" : "Semua draft sudah diproses"
          }
          tone={drafts.length > 0 ? "warning" : "default"}
        />
        <StatCard
          label="Estimasi Nilai Draft"
          value={formatRupiah(draftValue)}
          hint="Total harga × kg seluruh draft"
        />
        <StatCard
          label="Disetujui / Selesai"
          value={String(approvedOrDoneCount)}
          hint="Sudah diterbitkan ke mitra"
        />
      </div>

      {/* Mode Switcher */}
      <div className="mb-4 inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1">
        <button
          type="button"
          onClick={() => setMode("auto")}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            mode === "auto"
              ? "bg-white text-ocean-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Bot className="h-3.5 w-3.5" />
          Otomatis (AI / Planner)
        </button>
        <button
          type="button"
          onClick={() => setMode("manual")}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            mode === "manual"
              ? "bg-white text-ocean-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Wrench className="h-3.5 w-3.5" />
          Susun Manual
        </button>
      </div>

      {mode === "auto" ? (
        <BatchSelectorCard
          unallocated={unallocated}
          expiredCount={expiredUnallocatedCount}
          selectedBatchIds={selectedBatchIds}
          busy={busyId === "plan"}
          onToggleBatch={toggleBatch}
          onSelectUrgent={handleSelectUrgent}
          onClearSelection={() => setSelectedBatchIds([])}
          onPlan={() => void handlePlan()}
        />
      ) : (
        <ManualAllocationBuilder
          key={`manual-${unallocated.map((u) => `${u.batch.id}:${u.remaining_kg}`).join(",")}`}
          unallocated={unallocated}
          partners={partners}
          demands={demands}
          busy={busyId === "manual"}
          onSubmit={(items) => void handleCreateManual(items)}
        />
      )}

      <section className="mt-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-base font-bold text-ocean-900">
            Daftar Rencana Alokasi
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {FILTER_LABELS.map((opt) => {
              const count =
                opt.key === "all"
                  ? allocations.length
                  : allocations.filter((a) => a.status === opt.key).length;
              const active = filter === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setFilter(opt.key)}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    active
                      ? "border-ocean-600 bg-ocean-600 text-white shadow-sm"
                      : "border-slate-200 bg-white text-slate-700 hover:border-ocean-200 hover:bg-ocean-50"
                  }`}
                >
                  {opt.label}
                  <span
                    className={`inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 py-0.5 font-sans text-[11px] font-semibold leading-none tabular-nums ${
                      active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {filteredAllocations.length === 0 ? (
          <EmptyState
            title="Belum ada rencana alokasi pada filter ini"
            description="Pilih batch di tab Otomatis atau susun langsung di tab Susun Manual."
          />
        ) : (
          filteredAllocations.map((allocation) => (
            <AllocationCard
              key={allocation.id}
              allocation={allocation}
              isEditing={editingAllocId === allocation.id}
              lineEdits={lineEdits}
              busyId={busyId}
              onStartEdit={startEdit}
              onCancelEdit={() => setEditingAllocId(null)}
              onChangeLineEdit={changeLineEdit}
              onSaveRevision={(id) => void handleSaveRevision(id)}
              onRequestApprove={setApproveTarget}
              onRequestComplete={setCompleteTarget}
              onRequestDelete={setDeleteTarget}
            />
          ))
        )}
      </section>

      {approveTarget && (
        <ApproveAllocationDialog
          allocation={approveTarget}
          busy={busyId === approveTarget.id}
          onClose={() => setApproveTarget(null)}
          onConfirm={() => void handleConfirmApprove()}
        />
      )}

      {completeTarget && (
        <CompleteAllocationDialog
          allocation={completeTarget}
          busy={busyId === `complete:${completeTarget.id}`}
          onClose={() => setCompleteTarget(null)}
          onConfirm={() => void handleConfirmComplete()}
        />
      )}

      {deleteTarget && (
        <DeleteDraftDialog
          allocation={deleteTarget}
          busy={busyId === `delete:${deleteTarget.id}`}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => void handleConfirmDelete()}
        />
      )}
    </div>
  );
}
