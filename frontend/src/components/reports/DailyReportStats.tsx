import { formatKg, formatRupiah } from "../../lib/format";
import type { DailyReport } from "../../types/api";
import { StatCard } from "../ui/StatCard";

interface DailyReportStatsProps {
  report: DailyReport;
}

function formatSignedRupiah(value: number): string {
  const prefix = value > 0 ? "+" : value < 0 ? "-" : "±";
  return `${prefix}${formatRupiah(Math.abs(value))}`;
}

export function DailyReportStats({ report }: DailyReportStatsProps) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Stok Terkunci / Terjual"
          value={formatKg(report.dealt_kg)}
          hint={`dari ${formatKg(report.total_kg)} (${report.batches} batch)`}
          tone="accent"
        />
        <StatCard
          label="Nilai Transaksi Aktif"
          value={formatRupiah(report.total_value)}
          hint={`${report.deals} transaksi (non-batal)`}
        />
        <StatCard
          label="Sisa Piutang"
          value={formatRupiah(report.outstanding_receivable)}
          hint={`Belum teralokasi: ${formatKg(report.unallocated_kg)}`}
          tone={report.outstanding_receivable > 0 ? "warning" : "default"}
        />
        <StatCard
          label="Ditolak / Kedaluwarsa"
          value={`${report.rejected_offers} / ${report.expired_offers}`}
          hint="Penawaran yang memicu alih stok"
        />
      </div>

      <section className="mt-6">
        <h2 className="mb-3 font-sans text-xs font-bold uppercase tracking-wider text-slate-500">
          Indikator Dampak &amp; Kepatuhan (Proposal §F)
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Kecepatan Alokasi"
            value={`${report.allocation_speed_minutes} mnt`}
            hint="Rata-rata konfirmasi hingga deal terkunci"
          />
          <StatCard
            label="Stok Aktif Terserap"
            value={`${report.absorption_rate_pct}%`}
            hint="Rasio dealt / stok non-expired"
            tone={report.absorption_rate_pct >= 80 ? "accent" : "warning"}
          />
          <StatCard
            label="Selisih Harga vs Tengkulak"
            value={formatSignedRupiah(report.avg_diff_vs_tengkulak)}
            hint={`vs kemarin: ${formatSignedRupiah(report.avg_diff_vs_yesterday)}/kg`}
            tone={report.avg_diff_vs_tengkulak >= 0 ? "default" : "danger"}
          />
          <StatCard
            label="Offer Tanpa Approval"
            value={String(report.unapproved_offers_sent)}
            hint="Target kepatuhan: 0 offer"
            tone={report.unapproved_offers_sent === 0 ? "accent" : "danger"}
          />
        </div>
      </section>
    </>
  );
}
