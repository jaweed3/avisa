import { useEffect, useState } from "react";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { StatusBadge } from "../components/ui/StatusBadge";
import { api, extractApiError } from "../lib/api";
import { formatKg, formatRupiah, shortCode } from "../lib/format";
import { useBoardStore } from "../stores/board.store";

export function DealsPage() {
  const { deals, partners, error, loadDeals, clearError } = useBoardStore();
  const [actualInputs, setActualInputs] = useState<Record<string, string>>({});
  const [paidInputs, setPaidInputs] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    void loadDeals();
  }, [loadDeals]);

  const partnerName = (partnerId: string) =>
    partners.find((p) => p.id === partnerId)?.name ?? partnerId;

  const handleSettle = async (dealId: string, fallbackKg: number, fallbackPrice: number) => {
    setBusyId(dealId);
    setNotice(null);
    try {
      const actual_kg = Number(actualInputs[dealId] ?? fallbackKg);
      const paid_amount = Number(paidInputs[dealId] ?? Math.round(actual_kg * fallbackPrice));
      await api.post(`/api/deals/${dealId}/settle`, { actual_kg, paid_amount });
      setNotice({ tone: "success", message: `Transaksi ${shortCode(dealId)} berhasil dilunasi.` });
      await loadDeals();
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Transaksi Terkunci & Piutang"
        description="Catat berat timbang aktual dan pelunasan setelah pengambilan ikan oleh mitra."
      />

      {error && <AlertBanner tone="error" message={error} onClose={clearError} />}
      {notice && (
        <AlertBanner tone={notice.tone} message={notice.message} onClose={() => setNotice(null)} />
      )}

      {deals.length === 0 ? (
        <EmptyState
          title="Belum ada transaksi terkunci"
          description="Transaksi muncul otomatis ketika mitra menerima penawaran atau nego disetujui."
        />
      ) : (
        <div className="space-y-3">
          {deals.map((deal) => {
            const outstanding = Math.max(0, deal.receivable - deal.paid_amount);
            return (
              <div key={deal.id} className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-600">
                        {shortCode(deal.id)}
                      </span>
                      <StatusBadge value={deal.status} />
                    </div>
                    <p className="mt-1 text-base font-semibold text-slate-900">
                      {partnerName(deal.partner_id)}
                    </p>
                    <p className="text-sm text-slate-600">
                      Deal {formatKg(deal.kg)} @ {formatRupiah(deal.price_per_kg)} · Piutang{" "}
                      {formatRupiah(deal.receivable)} · Sisa {formatRupiah(outstanding)}
                    </p>
                  </div>

                  {deal.status === "locked" ? (
                    <div className="flex flex-wrap items-end gap-2">
                      <div>
                        <label className="block text-xs text-slate-600">Timbang Aktual (kg)</label>
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          value={actualInputs[deal.id] ?? String(deal.kg)}
                          onChange={(e) =>
                            setActualInputs((prev) => ({ ...prev, [deal.id]: e.target.value }))
                          }
                          className="mt-1 w-28 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600">Dibayar (Rp)</label>
                        <input
                          type="number"
                          min={0}
                          value={paidInputs[deal.id] ?? String(deal.receivable)}
                          onChange={(e) =>
                            setPaidInputs((prev) => ({ ...prev, [deal.id]: e.target.value }))
                          }
                          className="mt-1 w-36 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={busyId === deal.id}
                        onClick={() => void handleSettle(deal.id, deal.kg, deal.price_per_kg)}
                        className="rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
                      >
                        {busyId === deal.id ? "Menyimpan..." : "Settle"}
                      </button>
                    </div>
                  ) : (
                    <div className="text-right text-xs text-slate-600">
                      <p>Aktual: {deal.actual_kg !== null ? formatKg(deal.actual_kg) : "—"}</p>
                      <p>Dibayar: {formatRupiah(deal.paid_amount)}</p>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
