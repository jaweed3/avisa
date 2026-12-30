import { formatKg, formatRupiah } from "../../lib/format";
import type { DailyReport } from "../../types/api";
import { StatCard } from "../ui/StatCard";

interface DailyReportStatsProps {
  report: DailyReport;
}

export function DailyReportStats({ report }: DailyReportStatsProps) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Stok / Terkunci"
          value={formatKg(report.dealt_kg)}
          hint={`dari ${formatKg(report.total_kg)} (${report.batches} batch)`}
          tone="accent"
        />
        <StatCard
          label="Nilai Transaksi"
          value={formatRupiah(report.total_value)}
          hint={`${report.deals} transaksi`}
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
        <h2 className="mb-3 font-sans text-sm font-semibold uppercase tracking-wide text-slate-600">
          Indikator Dampak &amp; Kepatuhan (Proposal §F)
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Kecepatan Alokasi"
            value={`${report.allocation_speed_minutes} mnt`}
            hint="Rata-rata konfirmasi → deal terkunci"
          />
          <StatCard
            label="Stok Terserap"
            value={`${report.absorption_rate_pct}%`}
            hint="Persentase kg terkunci"
            tone={report.absorption_rate_pct >= 80 ? "accent" : "warning"}
          />
          <StatCard
            label="Selisih Harga"
            value={`+${formatRupiah(report.avg_diff_vs_tengkulak)}`}
            hint={`vs kemarin: ${report.avg_diff_vs_yesterday >= 0 ? "+" : ""}${formatRupiah(report.avg_diff_vs_yesterday)}/kg`}
          />
          <StatCard
            label="Kepatuhan Approval"
            value={String(report.unapproved_offers_sent)}
            hint="Target: 0 offer tanpa persetujuan"
            tone={report.unapproved_offers_sent === 0 ? "accent" : "danger"}
          />
        </div>
      </section>
    </>
  );
}
