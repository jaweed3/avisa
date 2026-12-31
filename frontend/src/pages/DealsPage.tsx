import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { DealCard } from "../components/deals/DealCard";
import { PickupTicketModal } from "../components/deals/PickupTicketModal";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { api, extractApiError } from "../lib/api";
import { dealTicketCode, shortCode } from "../lib/format";
import { useBoardStore } from "../stores/board.store";
import type { DealRecord } from "../types/api";

export function DealsPage() {
  const { deals, partners, error, loadDeals, clearError } = useBoardStore();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [query, setQuery] = useState("");
  const [ticketDeal, setTicketDeal] = useState<DealRecord | null>(null);

  useEffect(() => {
    void loadDeals();
  }, [loadDeals]);

  const getPartnerName = (partnerId: string) =>
    partners.find((p) => p.id === partnerId)?.name ?? partnerId;

  const trimmed = query.trim().toLowerCase();
  const filteredDeals = trimmed
    ? deals.filter((deal) => {
        const code = dealTicketCode(deal).toLowerCase();
        const partner = getPartnerName(deal.partner_id).toLowerCase();
        const idShort = shortCode(deal.id).toLowerCase();
        return code.includes(trimmed) || partner.includes(trimmed) || idShort.includes(trimmed);
      })
    : deals;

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
        description="Cocokkan kode tiket pengambilan mitra di dermaga, lalu catat berat timbang aktual dan pelunasan."
      />

      {error && <AlertBanner tone="error" message={error} onClose={clearError} />}
      {notice && (
        <AlertBanner tone={notice.tone} message={notice.message} onClose={() => setNotice(null)} />
      )}

      {deals.length > 0 && (
        <div className="relative mb-5 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari kode tiket (mis. AVS-4M9K) atau nama mitra..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-10 pr-3.5 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
          />
        </div>
      )}

      {filteredDeals.length === 0 ? (
        <EmptyState
          title={deals.length === 0 ? "Belum ada transaksi terkunci" : "Kode tiket tidak ditemukan"}
          description={
            deals.length === 0
              ? "Transaksi muncul otomatis ketika mitra menerima penawaran atau nego disetujui."
              : "Coba periksa kembali kode tiket AVS-XXXX atau nama mitra."
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredDeals.map((deal) => (
            <DealCard
              key={deal.id}
              deal={deal}
              partnerName={getPartnerName(deal.partner_id)}
              busy={busyId === deal.id}
              onSettle={(id, kg, paid) => void handleSettle(id, kg, paid)}
              onViewTicket={setTicketDeal}
            />
          ))}
        </div>
      )}

      {ticketDeal && (
        <PickupTicketModal
          deal={ticketDeal}
          partnerName={getPartnerName(ticketDeal.partner_id)}
          onClose={() => setTicketDeal(null)}
        />
      )}
    </div>
  );
}
