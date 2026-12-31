import { RefreshCw, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  CancelDealDialog,
  PayOutstandingDialog,
  SettleDealDialog,
} from "../components/deals/DealActionDialogs";
import { DealCard } from "../components/deals/DealCard";
import { PickupTicketModal } from "../components/deals/PickupTicketModal";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { StatCard } from "../components/ui/StatCard";
import { extractApiError } from "../lib/api";
import { dealIsOverdue, dealOutstanding } from "../lib/deals";
import { dealTicketCode, formatRupiah, shortCode } from "../lib/format";
import { useBoardStore } from "../stores/board.store";
import type { DealRecord } from "../types/api";

type DealFilter = "all" | "locked" | "outstanding" | "overdue" | "paid" | "cancelled";

const FILTER_OPTIONS: Array<{ key: DealFilter; label: string }> = [
  { key: "all", label: "Semua" },
  { key: "locked", label: "Terkunci" },
  { key: "outstanding", label: "Sisa Piutang" },
  { key: "overdue", label: "Menunggak" },
  { key: "paid", label: "Lunas" },
  { key: "cancelled", label: "Dibatalkan" },
];

function matchDealFilter(deal: DealRecord, filter: DealFilter): boolean {
  const outstanding = dealOutstanding(deal);
  switch (filter) {
    case "locked":
      return deal.status === "locked";
    case "outstanding":
      return deal.status === "settled" && outstanding > 0;
    case "overdue":
      return dealIsOverdue(deal);
    case "paid":
      return deal.payment_status
        ? deal.payment_status === "paid"
        : deal.status === "settled" && outstanding === 0;
    case "cancelled":
      return deal.status === "cancelled";
    default:
      return true;
  }
}

export function DealsPage() {
  const {
    deals,
    partners,
    loading,
    error,
    loadDeals,
    settleDeal,
    cancelDeal,
    recordDealPayment,
    clearError,
  } = useBoardStore();

  const [filter, setFilter] = useState<DealFilter>("all");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  const [ticketDeal, setTicketDeal] = useState<DealRecord | null>(null);
  const [settleTarget, setSettleTarget] = useState<{
    deal: DealRecord;
    actualKg: number;
    paidAmount: number;
  } | null>(null);
  const [cancelTarget, setCancelTarget] = useState<DealRecord | null>(null);
  const [payTarget, setPayTarget] = useState<DealRecord | null>(null);

  useEffect(() => {
    void loadDeals();
  }, [loadDeals]);

  const getPartnerName = (partnerId: string) =>
    partners.find((p) => p.id === partnerId)?.name ?? partnerId;

  const lockedCount = deals.filter((d) => d.status === "locked").length;
  const totalOutstanding = deals
    .filter((d) => d.status !== "cancelled")
    .reduce((sum, d) => sum + dealOutstanding(d), 0);
  const overdueCount = deals.filter((d) => dealIsOverdue(d)).length;
  const totalPaid = deals.reduce((sum, d) => sum + d.paid_amount, 0);
  const settledOrCancelled = deals.filter((d) => d.status !== "locked").length;

  const filteredDeals = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    return deals.filter((deal) => {
      if (!matchDealFilter(deal, filter)) return false;
      if (!trimmed) return true;
      const code = dealTicketCode(deal).toLowerCase();
      const partner = getPartnerName(deal.partner_id).toLowerCase();
      const species = (deal.species ?? "").toLowerCase();
      const idShort = shortCode(deal.id).toLowerCase();
      return (
        code.includes(trimmed) ||
        partner.includes(trimmed) ||
        species.includes(trimmed) ||
        idShort.includes(trimmed)
      );
    });
  }, [deals, partners, filter, query]);

  const handleConfirmSettle = async () => {
    if (!settleTarget) return;
    setBusyId(settleTarget.deal.id);
    setNotice(null);
    try {
      const msg = await settleDeal(
        settleTarget.deal.id,
        settleTarget.actualKg,
        settleTarget.paidAmount,
      );
      setNotice({ tone: "success", message: msg });
      setSettleTarget(null);
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmCancel = async (reason: string) => {
    if (!cancelTarget) return;
    setBusyId(cancelTarget.id);
    setNotice(null);
    try {
      const msg = await cancelDeal(cancelTarget.id, reason);
      setNotice({ tone: "success", message: msg });
      setCancelTarget(null);
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmPay = async (amount: number) => {
    if (!payTarget) return;
    setBusyId(payTarget.id);
    setNotice(null);
    try {
      const msg = await recordDealPayment(payTarget.id, amount);
      setNotice({ tone: "success", message: msg });
      setPayTarget(null);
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
        description="Cocokkan kode tiket pengambilan mitra di dermaga, catat timbang aktual, kelola pelunasan piutang, atau batalkan transaksi yang belum diambil."
        actions={
          <button
            type="button"
            onClick={() => void loadDeals()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Muat ulang
          </button>
        }
      />

      {error && <AlertBanner tone="error" message={error} onClose={clearError} />}
      {notice && (
        <AlertBanner tone={notice.tone} message={notice.message} onClose={() => setNotice(null)} />
      )}

      {overdueCount > 0 && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <strong className="font-semibold">{overdueCount} transaksi menunggak</strong> — sudah
          lewat batas waktu pembayaran. Gunakan filter <em>Menunggak</em> untuk menagih piutangnya.
        </div>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Terkunci / Siap Ambil"
          value={String(lockedCount)}
          hint="Menunggu serah terima di dermaga"
          tone="accent"
        />
        <StatCard
          label="Total Piutang Aktif"
          value={formatRupiah(totalOutstanding)}
          hint="Terkunci + sisa piutang belum lunas"
          tone={totalOutstanding > 0 ? "warning" : "default"}
        />
        <StatCard
          label="Total Terbayar"
          value={formatRupiah(totalPaid)}
          hint="Sudah diterima hari ini"
        />
        <StatCard
          label="Selesai / Dibatalkan"
          value={String(settledOrCancelled)}
          hint="Transaksi tertutup"
        />
      </div>

      {/* Filter & Search */}
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {FILTER_OPTIONS.map((opt) => {
            const count = deals.filter((d) => matchDealFilter(d, opt.key)).length;
            const active = filter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setFilter(opt.key)}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "border-ocean-600 bg-ocean-600 text-white shadow-sm"
                    : "border-slate-200 bg-white text-slate-700 hover:border-ocean-200 hover:bg-ocean-50"
                }`}
              >
                {opt.label}
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                    active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative min-w-[220px] sm:w-72">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari tiket (AVS-XXXX), mitra, ikan..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-10 pr-3.5 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
          />
        </div>
      </div>

      {filteredDeals.length === 0 ? (
        <EmptyState
          title={deals.length === 0 ? "Belum ada transaksi terkunci" : "Transaksi tidak ditemukan"}
          description={
            deals.length === 0
              ? "Transaksi muncul otomatis ketika mitra menerima penawaran atau nego disetujui."
              : "Coba ubah filter status atau periksa kode tiket AVS-XXXX."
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
              onRequestSettle={(d, kg, paid) =>
                setSettleTarget({ deal: d, actualKg: kg, paidAmount: paid })
              }
              onRequestCancel={setCancelTarget}
              onRequestPay={setPayTarget}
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

      {settleTarget && (
        <SettleDealDialog
          deal={settleTarget.deal}
          partnerName={getPartnerName(settleTarget.deal.partner_id)}
          actualKg={settleTarget.actualKg}
          paidAmount={settleTarget.paidAmount}
          busy={busyId === settleTarget.deal.id}
          onClose={() => setSettleTarget(null)}
          onConfirm={() => void handleConfirmSettle()}
        />
      )}

      {cancelTarget && (
        <CancelDealDialog
          deal={cancelTarget}
          partnerName={getPartnerName(cancelTarget.partner_id)}
          busy={busyId === cancelTarget.id}
          onClose={() => setCancelTarget(null)}
          onConfirm={(reason) => void handleConfirmCancel(reason)}
        />
      )}

      {payTarget && (
        <PayOutstandingDialog
          deal={payTarget}
          partnerName={getPartnerName(payTarget.partner_id)}
          busy={busyId === payTarget.id}
          onClose={() => setPayTarget(null)}
          onConfirm={(amount) => void handleConfirmPay(amount)}
        />
      )}
    </div>
  );
}
