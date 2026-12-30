import { ShieldCheck } from "lucide-react";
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
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    void loadAllocations();
  }, [loadAllocations]);

  const unallocated = supply.filter((item) => item.remainingKg > 0);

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
      await api.post("/api/allocations/plan", { batchIds: selectedBatchIds });
      setSelectedBatchIds([]);
      setNotice({
        tone: "success",
        message: "Rencana alokasi draft disusun. Tinjau pembanding harga lalu setujui.",
      });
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
        description="Bandingkan harga penawaran dengan harga kemarin dan harga tengkulak sebelum menyetujui pengiriman penawaran."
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
                        Sisa {formatKg(item.remainingKg)} · Es {item.batch.ice}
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
          allocations.map((allocation) => (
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
                    {formatDateTimeWib(allocation.createdAt)}
                  </span>
                </div>
                {allocation.status === "draft" ? (
                  <button
                    type="button"
                    disabled={busyId === allocation.id}
                    onClick={() => void handleApprove(allocation.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {busyId === allocation.id ? "Menyetujui..." : "Setujui & Kirim Penawaran"}
                  </button>
                ) : (
                  <span className="text-xs font-medium text-emerald-700">
                    Disetujui{" "}
                    {allocation.approvedAt ? formatDateTimeWib(allocation.approvedAt) : ""}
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
                        <td className="px-5 py-3 font-medium text-slate-900">{line.partnerName}</td>
                        <td className="px-5 py-3 capitalize text-slate-700">
                          {line.species ?? shortCode(line.batchId)}
                          {line.grade ? ` (Grade ${line.grade})` : ""}
                        </td>
                        <td className="px-5 py-3">{formatKg(line.kg)}</td>
                        <td className="px-5 py-3 font-semibold text-ocean-800">
                          {formatRupiah(line.pricePerKg)}
                        </td>
                        <td className="px-5 py-3 text-slate-600">
                          {formatRupiah(line.yesterdayPrice)}
                        </td>
                        <td className="px-5 py-3 text-slate-600">
                          {formatRupiah(line.tengkulakPrice)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
