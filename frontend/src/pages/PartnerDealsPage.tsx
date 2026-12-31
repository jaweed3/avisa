import { RefreshCw, Ticket } from "lucide-react";
import { useEffect, useState } from "react";
import { PickupTicketModal } from "../components/deals/PickupTicketModal";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { StatCard } from "../components/ui/StatCard";
import { StatusBadge } from "../components/ui/StatusBadge";
import { dealTicketCode, formatKg, formatRupiah } from "../lib/format";
import { useBoardStore } from "../stores/board.store";
import type { DealRecord } from "../types/api";

const STATUS_LABEL: Record<string, string> = {
  locked: "Aktif (Terkunci)",
  settled: "Selesai",
  cancelled: "Dibatalkan",
};

export function PartnerDealsPage() {
  const { deals, partnerProfile, loading, error, loadMitraBoard, clearError } = useBoardStore();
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
    .reduce((sum, d) => sum + Math.max(0, d.receivable - d.paid_amount), 0);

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
          hint={outstanding > 0 ? "Belum tercatat lunas" : "Seluruh tagihan lunas"}
          tone={outstanding > 0 ? "warning" : "default"}
        />
      </div>

      {deals.length === 0 ? (
        <EmptyState
          title="Belum ada transaksi tercatat"
          description="Transaksi & kode tiket ambil muncul otomatis ketika Anda menerima penawaran atau negosiasi disetujui pelelang."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Kode Tiket</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Berat (Awal / Aktual)</th>
                <th className="px-4 py-3">Harga / kg</th>
                <th className="px-4 py-3">Tagihan</th>
                <th className="px-4 py-3">Dibayar / Sisa</th>
                <th className="px-4 py-3 text-right">Bukti Ambil</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {deals.map((deal) => {
                const remain = Math.max(0, deal.receivable - deal.paid_amount);
                return (
                  <tr key={deal.id} className="hover:bg-slate-50/80">
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="inline-flex items-center gap-1 rounded-lg border border-ocean-200 bg-ocean-50 px-2 py-0.5 font-mono text-xs font-bold text-ocean-800">
                        <Ticket className="h-3 w-3 text-lagoon-teal" />
                        {dealTicketCode(deal)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        value={deal.status}
                        label={STATUS_LABEL[deal.status] ?? deal.status}
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                      {formatKg(deal.kg)}{" "}
                      <span className="text-xs text-slate-500">
                        / {deal.actual_kg !== null ? formatKg(deal.actual_kg) : "—"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                      {formatRupiah(deal.price_per_kg)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums text-slate-900">
                      {formatRupiah(deal.receivable)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs tabular-nums">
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
