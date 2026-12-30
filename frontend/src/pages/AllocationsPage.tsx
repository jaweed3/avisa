import { useEffect, useState } from "react";
import { AllocationCard, type LineEditMap } from "../components/allocations/AllocationCard";
import { BatchSelectorCard } from "../components/allocations/BatchSelectorCard";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { api, extractApiError } from "../lib/api";
import { useBoardStore } from "../stores/board.store";

export function AllocationsPage() {
  const { allocations, supply, error, loadAllocations, clearError } = useBoardStore();
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [editingAllocId, setEditingAllocId] = useState<string | null>(null);
  const [lineEdits, setLineEdits] = useState<LineEditMap>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    void loadAllocations();
  }, [loadAllocations]);

  const unallocated = supply.filter((item) => item.remaining_kg > 0);

  const toggleBatch = (batchId: string) => {
    setSelectedBatchIds((prev) =>
      prev.includes(batchId) ? prev.filter((id) => id !== batchId) : [...prev, batchId],
    );
  };

  const handlePlan = async () => {
    if (selectedBatchIds.length === 0) return;
    setBusyId("plan");
    setNotice(null);
    try {
      await api.post("/api/allocations/plan", { batch_ids: selectedBatchIds });
      setSelectedBatchIds([]);
      setNotice({
        tone: "success",
        message: "Rencana alokasi draft disusun. Tinjau, revisi bila perlu, lalu setujui.",
      });
      await loadAllocations();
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
      return {
        ...prev,
        [lineId]: { ...current, [field]: value },
      };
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
      await api.patch(`/api/allocations/${allocationId}/lines`, { items });
      setEditingAllocId(null);
      setNotice({ tone: "success", message: "Revisi draft rencana alokasi berhasil disimpan." });
      await loadAllocations();
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleApprove = async (allocationId: string) => {
    setBusyId(allocationId);
    setNotice(null);
    try {
      await api.post(`/api/allocations/${allocationId}/approve`, {});
      setNotice({
        tone: "success",
        message: "Approval gate dibuka: penawaran diterbitkan ke mitra terkait.",
      });
      await loadAllocations();
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Rencana Alokasi & Approval Gate"
        description="Bandingkan harga penawaran dengan harga kemarin dan harga tengkulak, revisi draft bila perlu, lalu setujui pengiriman penawaran."
      />

      {error && <AlertBanner tone="error" message={error} onClose={clearError} />}
      {notice && (
        <AlertBanner tone={notice.tone} message={notice.message} onClose={() => setNotice(null)} />
      )}

      <BatchSelectorCard
        unallocated={unallocated}
        selectedBatchIds={selectedBatchIds}
        busy={busyId === "plan"}
        onToggleBatch={toggleBatch}
        onPlan={() => void handlePlan()}
      />

      <section className="mt-8 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">Daftar Rencana Alokasi</h2>
        {allocations.length === 0 ? (
          <EmptyState
            title="Belum ada rencana alokasi"
            description="Pilih batch di atas untuk menyusun rencana pembagian otomatis."
          />
        ) : (
          allocations.map((allocation) => (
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
              onApprove={(id) => void handleApprove(id)}
            />
          ))
        )}
      </section>
    </div>
  );
}
