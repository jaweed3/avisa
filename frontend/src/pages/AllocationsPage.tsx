import { Pencil, ShieldCheck, X } from "lucide-react";
import { useEffect, useState } from "react";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { StatusBadge } from "../components/ui/StatusBadge";
import { api, extractApiError } from "../lib/api";
import { formatDateTimeWib, formatKg, formatRupiah, shortCode } from "../lib/format";
import { useBoardStore } from "../stores/board.store";

export function AllocationsPage() {
  const { allocations, supply, error, loadAllocations, clearError } = useBoardStore();
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [editingAllocId, setEditingAllocId] = useState<string | null>(null);
  const [lineEdits, setLineEdits] = useState<Record<string, { kg: string; price_per_kg: string }>>(
    {},
  );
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
    const initial: Record<string, { kg: string; price_per_kg: string }> = {};
    for (const line of alloc.items) {
      initial[line.id] = { kg: String(line.kg), price_per_kg: String(line.price_per_kg) };
    }
    setLineEdits(initial);
    setEditingAllocId(allocationId);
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

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            Pilih Batch untuk Disusun Alokasinya
          </h2>
          <button
            type="button"
            disabled={selectedBatchIds.length === 0 || busyId === "plan"}
            onClick={() => void handlePlan()}
            className="rounded-lg bg-ocean-600 px-4 py-2 text-sm font-medium text-white hover:bg-ocean-700 disabled:opacity-50"
          >
            {busyId === "plan" ? "Menyusun..." : `Susun Rencana (${selectedBatchIds.length} batch)`}
          </button>
        </div>

        {unallocated.length === 0 ? (
          <p className="text-sm text-slate-500">
            Tidak ada batch tersisa hari ini. Tambahkan batch di halaman Catat Tangkapan.
          </p>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {unallocated.map((item) => {
              const checked = selectedBatchIds.includes(item.batch.id);
              return (
                <label
                  key={item.batch.id}
                  className={`flex cursor-pointer items-center justify-between rounded-lg border p-3 transition ${
                    checked ? "border-ocean-600 bg-ocean-50" : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleBatch(item.batch.id)}
                      className="h-4 w-4 accent-ocean-600"
                    />
                    <div>
                      <p className="text-sm font-medium capitalize text-slate-900">
                        {item.batch.species} · Grade {item.batch.grade}
                      </p>
                      <p className="text-xs text-slate-500">
                        Sisa {formatKg(item.remaining_kg)} · Es {item.batch.ice} ·{" "}
                        {item.freshness_minutes_left} mnt
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-medium text-slate-600">
                    {shortCode(item.batch.id)}
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </section>

      <section className="mt-8 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">Daftar Rencana Alokasi</h2>
        {allocations.length === 0 ? (
          <EmptyState
            title="Belum ada rencana alokasi"
            description="Pilih batch di atas untuk menyusun rencana pembagian otomatis."
          />
        ) : (
          allocations.map((allocation) => {
            const isEditing = editingAllocId === allocation.id;
            return (
              <div
                key={allocation.id}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-sm font-semibold text-slate-800">
                      {shortCode(allocation.id)}
                    </span>
                    <StatusBadge value={allocation.status} />
                    <span className="text-xs text-slate-500">
                      {formatDateTimeWib(allocation.created_at)}
                    </span>
                  </div>
                  {allocation.status === "draft" ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {isEditing ? (
                        <>
                          <button
                            type="button"
                            disabled={busyId === `revise:${allocation.id}`}
                            onClick={() => void handleSaveRevision(allocation.id)}
                            className="rounded-lg bg-ocean-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-ocean-700 disabled:opacity-60"
                          >
                            Simpan Revisi
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingAllocId(null)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
                          >
                            <X className="h-3.5 w-3.5" />
                            Batal
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startEdit(allocation.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Revisi Draft
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyId === allocation.id || isEditing}
                        onClick={() => void handleApprove(allocation.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        {busyId === allocation.id ? "Menyetujui..." : "Setujui & Kirim Penawaran"}
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs font-medium text-emerald-700">
                      Disetujui{" "}
                      {allocation.approved_at ? formatDateTimeWib(allocation.approved_at) : ""}
                    </span>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-5 py-2.5">Mitra</th>
                        <th className="px-5 py-2.5">Ikan</th>
                        <th className="px-5 py-2.5">Berat</th>
                        <th className="px-5 py-2.5">Harga Tawaran</th>
                        <th className="px-5 py-2.5">Harga Kemarin</th>
                        <th className="px-5 py-2.5">Harga Tengkulak</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {allocation.items.map((line) => (
                        <tr key={line.id}>
                          <td className="px-5 py-3 font-medium text-slate-900">
                            {line.partner_name}
                          </td>
                          <td className="px-5 py-3 capitalize text-slate-700">
                            {line.species ?? shortCode(line.batch_id)}
                            {line.grade ? ` (Grade ${line.grade})` : ""}
                          </td>
                          <td className="px-5 py-3">
                            {isEditing ? (
                              <input
                                type="number"
                                step="0.5"
                                min={0.5}
                                value={lineEdits[line.id]?.kg ?? String(line.kg)}
                                onChange={(e) =>
                                  setLineEdits((prev) => ({
                                    ...prev,
                                    [line.id]: {
                                      kg: e.target.value,
                                      price_per_kg:
                                        prev[line.id]?.price_per_kg ?? String(line.price_per_kg),
                                    },
                                  }))
                                }
                                className="w-24 rounded-md border border-slate-300 px-2 py-1 text-sm"
                              />
                            ) : (
                              formatKg(line.kg)
                            )}
                          </td>
                          <td className="px-5 py-3 font-semibold text-ocean-800">
                            {isEditing ? (
                              <input
                                type="number"
                                min={1000}
                                value={
                                  lineEdits[line.id]?.price_per_kg ?? String(line.price_per_kg)
                                }
                                onChange={(e) =>
                                  setLineEdits((prev) => ({
                                    ...prev,
                                    [line.id]: {
                                      kg: prev[line.id]?.kg ?? String(line.kg),
                                      price_per_kg: e.target.value,
                                    },
                                  }))
                                }
                                className="w-28 rounded-md border border-slate-300 px-2 py-1 text-sm"
                              />
                            ) : (
                              formatRupiah(line.price_per_kg)
                            )}
                          </td>
                          <td className="px-5 py-3 text-slate-600">
                            {formatRupiah(line.yesterday_price)}
                          </td>
                          <td className="px-5 py-3 text-slate-600">
                            {formatRupiah(line.tengkulak_price)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
