import { useEffect, useState } from "react";
import { DealCard } from "../components/deals/DealCard";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { api, extractApiError } from "../lib/api";
import { shortCode } from "../lib/format";
import { useBoardStore } from "../stores/board.store";

export function DealsPage() {
  const { deals, partners, error, loadDeals, clearError } = useBoardStore();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    void loadDeals();
  }, [loadDeals]);

  const getPartnerName = (partnerId: string) =>
    partners.find((p) => p.id === partnerId)?.name ?? partnerId;

  const handleSettle = async (dealId: string, actualKg: number, paidAmount: number) => {
    setBusyId(dealId);
    setNotice(null);
    try {
      await api.post(`/api/deals/${dealId}/settle`, {
        actual_kg: actualKg,
        paid_amount: paidAmount,
      });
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
          {deals.map((deal) => (
            <DealCard
              key={deal.id}
              deal={deal}
              partnerName={getPartnerName(deal.partner_id)}
              busy={busyId === deal.id}
              onSettle={(id, kg, paid) => void handleSettle(id, kg, paid)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
