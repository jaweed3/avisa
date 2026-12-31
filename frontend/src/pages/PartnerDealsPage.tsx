import { RefreshCw, Search, Ticket } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { PickupTicketModal } from "../components/deals/PickupTicketModal";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { StatCard } from "../components/ui/StatCard";
import { StatusBadge } from "../components/ui/StatusBadge";
import { dealOutstanding, dealPaymentStatus } from "../lib/deals";
import { dealTicketCode, formatKg, formatRupiah } from "../lib/format";
import { useBoardStore } from "../stores/board.store";
import type { DealRecord } from "../types/api";

type PartnerDealFilter = "all" | "locked" | "outstanding" | "overdue" | "paid" | "cancelled";

const FILTER_OPTIONS: Array<{ key: PartnerDealFilter; label: string }> = [
  { key: "all", label: "Semua" },
  { key: "locked", label: "Aktif" },
  { key: "outstanding", label: "Sisa Tagihan" },
  { key: "overdue", label: "Menunggak" },
  { key: "paid", label: "Lunas" },
  { key: "cancelled", label: "Dibatalkan" },
];

function matchPartnerDeal(deal: DealRecord, filter: PartnerDealFilter): boolean {
  const remain = dealOutstanding(deal);
  const paymentStatus = dealPaymentStatus(deal);
  switch (filter) {
    case "locked":
      return deal.status === "locked";
    case "outstanding":
      return deal.status === "settled" && remain > 0 && paymentStatus !== "overdue";
    case "overdue":
      return paymentStatus === "overdue";
    case "paid":
      return paymentStatus === "paid";
    case "cancelled":
      return deal.status === "cancelled";
    default:
      return true;
  }
}

export function PartnerDealsPage() {
  const { deals, partnerProfile, loading, error, loadMitraBoard, clearError } = useBoardStore();
  const [filter, setFilter] = useState<PartnerDealFilter>("all");
  const [query, setQuery] = useState("");
  const [ticketDeal, setTicketDeal] = useState<DealRecord | null>(null);

  useEffect(() => {
    void loadMitraBoard();
  }, [loadMitraBoard]);

  const lockedCount = deals.filter((d) => d.status === "locked").length;
  const settledCount = deals.filter((d) => d.status === "settled").length;
  const totalKg = deals
    .filter((d) => d.status !== "cancelled")
    .reduce((sum, d) => sum + (d.actual_kg ?? d.kg), 0);
  const outstanding = deals
    .filter((d) => d.status !== "cancelled")
    .reduce((sum, d) => sum + dealOutstanding(d), 0);
  const overdueCount = deals.filter((d) => dealPaymentStatus(d) === "overdue").length;

  const filteredDeals = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    return deals.filter((deal) => {
      if (!matchPartnerDeal(deal, filter)) return false;
      if (!trimmed) return true;
      return (
        dealTicketCode(deal).toLowerCase().includes(trimmed) ||
        (deal.species ?? "").toLowerCase().includes(trimmed)
      );
    });
  }, [deals, filter, query]);

  return (
    <div>
      <PageHeader
        title="Transaksi & Tagihan"
        description="Gunakan kode tiket bukti hak ambil saat mengambil ikan di dermaga TPI. Koreksi timbang aktual dan pelunasan dicatat pelelang."
        actions={
          <button
            type="button"
            onClick={() => void loadMitraBoard()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Segarkan
          </button>
        }
      />

      {error && <AlertBanner tone="error" message={error} onClose={clearError} />}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Transaksi Aktif"
          value={String(lockedCount)}
          hint="Menunggu pengambilan / timbang"
          tone={lockedCount > 0 ? "accent" : "default"}
        />
        <StatCard label="Selesai" value={String(settledCount)} hint="Sudah ditimbang aktual" />
        <StatCard label="Total Volume" value={formatKg(totalKg)} hint="Tidak termasuk yang batal" />
        <StatCard
          label="Sisa Tagihan"
          value={formatRupiah(outstanding)}
          hint={
            overdueCount > 0
              ? `${overdueCount} transaksi menunggak`
              : outstanding > 0
                ? "Belum tercatat lunas"
                : "Seluruh tagihan lunas"
          }
          tone={overdueCount > 0 ? "danger" : outstanding > 0 ? "warning" : "default"}
        />
      </div>

      {overdueCount > 0 && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <strong className="font-semibold">{overdueCount} transaksi sudah menunggak.</strong>{" "}
          Segera lunasi lewat tombol <em>Catat Pelunasan</em> agar tidak menumpuk.
        </div>
      )}

      {deals.length > 0 && (
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {FILTER_OPTIONS.map((opt) => {
              const count = deals.filter((d) => matchPartnerDeal(d, opt.key)).length;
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

          <div className="relative min-w-[200px] sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari tiket atau ikan..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
            />
          </div>
        </div>
      )}

      {filteredDeals.length === 0 ? (
        <EmptyState
          title={deals.length === 0 ? "Belum ada transaksi tercatat" : "Transaksi tidak ditemukan"}
          description={
            deals.length === 0
              ? "Transaksi & kode tiket ambil muncul otomatis ketika Anda menerima penawaran atau negosiasi disetujui pelelang."
              : "Ubah filter status atau periksa kode tiket AVS-XXXX."
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Kode Tiket &amp; Ikan</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Berat</th>
                <th className="px-3 py-3">Harga / kg</th>
                <th className="px-3 py-3">Tagihan</th>
                <th className="px-3 py-3">Dibayar / Sisa</th>
                <th className="px-4 py-3 text-right">Bukti Ambil</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDeals.map((deal) => {
                const remain = Math.max(0, deal.receivable - deal.paid_amount);
                const badgeValue =
                  deal.status === "settled" && remain > 0 ? "negotiating" : deal.status;
                const badgeLabel =
                  deal.status === "locked"
                    ? "Aktif"
                    : deal.status === "cancelled"
                      ? "Dibatalkan"
                      : deal.actual_kg === 0
                        ? "Batal Ambil"
                        : remain > 0
                          ? "Sisa Tagihan"
                          : "Lunas";
                return (
                  <tr key={deal.id} className="hover:bg-slate-50/80">
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="inline-flex items-center gap-1 rounded-lg border border-ocean-200 bg-ocean-50 px-2 py-0.5 font-mono text-xs font-bold text-ocean-800">
                        <Ticket className="h-3 w-3 text-lagoon-teal" />
                        {dealTicketCode(deal)}
                      </span>
                      {deal.species && (
                        <p className="mt-1 text-xs font-medium capitalize text-slate-600">
                          {deal.species}
                          {deal.grade ? ` · Grade ${deal.grade}` : ""}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge value={badgeValue} label={badgeLabel} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs tabular-nums">
                      <span className="font-semibold text-slate-900">{formatKg(deal.kg)}</span>
                      <span className="text-slate-500">
                        {" "}
                        / {deal.actual_kg !== null ? formatKg(deal.actual_kg) : "—"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs tabular-nums">
                      {formatRupiah(deal.price_per_kg)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs font-semibold tabular-nums text-slate-900">
                      {formatRupiah(deal.receivable)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs tabular-nums">
                      <span className="text-emerald-700">{formatRupiah(deal.paid_amount)}</span>
                      <span className="text-slate-400"> / </span>
                      <span
                        className={remain > 0 ? "font-semibold text-rose-700" : "text-slate-500"}
                      >
                        {formatRupiah(remain)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setTicketDeal(deal)}
                        className="inline-flex items-center gap-1 rounded-lg border border-ocean-200 bg-ocean-50 px-2.5 py-1.5 text-xs font-semibold text-ocean-800 transition hover:bg-ocean-100"
                      >
                        <Ticket className="h-3.5 w-3.5" />
                        Tiket Ambil
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {ticketDeal && (
        <PickupTicketModal
          deal={ticketDeal}
          partnerName={partnerProfile?.name ?? "Mitra"}
          onClose={() => setTicketDeal(null)}
        />
      )}
    </div>
  );
}
