import { formatKg, formatRupiah } from "../../lib/format";
import type { DailyReport, ReceivableRow } from "../../types/api";
import { StatCard } from "../ui/StatCard";

interface DailyReportStatsProps {
  report: DailyReport;
}

function formatSignedRupiah(value: number): string {
  const prefix = value > 0 ? "+" : value < 0 ? "-" : "±";
  return `${prefix}${formatRupiah(Math.abs(value))}`;
}

const RECEIVABLE_STATUS_LABEL: Record<ReceivableRow["status"], string> = {
  paid: "Lunas",
  outstanding: "Belum jatuh tempo",
  overdue: "Menunggak",
  cancelled: "Dibatalkan",
};

const RECEIVABLE_STATUS_CLASS: Record<ReceivableRow["status"], string> = {
  paid: "bg-emerald-100 text-emerald-800",
  outstanding: "bg-amber-100 text-amber-800",
  overdue: "bg-rose-100 text-rose-800",
  cancelled: "bg-slate-100 text-slate-600",
};

export function DailyReportStats({ report }: DailyReportStatsProps) {
  const failedBatches = report.failed_batches ?? [];
  const receivables = report.receivables ?? [];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono font-semibold text-slate-700">
          {report.report_date}
        </span>
        <span
          className={`rounded-full px-2.5 py-1 font-semibold ${
            report.closed ? "bg-ocean-100 text-ocean-800" : "bg-emerald-100 text-emerald-800"
          }`}
        >
          {report.closed ? "Hari operasional ditutup" : "Hari operasional masih terbuka"}
        </span>
      </div>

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
          value={formatRupiah(report.total_outstanding_receivable ?? report.outstanding_receivable)}
          hint={`Piutang hari ini: ${formatRupiah(report.outstanding_receivable)}`}
          tone={
            (report.total_outstanding_receivable ?? report.outstanding_receivable) > 0
              ? "warning"
              : "default"
          }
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

      <section className="mt-6">
        <h2 className="mb-3 font-sans text-xs font-bold uppercase tracking-wider text-slate-500">
          Operasional &amp; Batch Gagal
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Alokasi Auto-Approve"
            value={String(report.auto_approved_allocations ?? 0)}
            hint="Draft yang disetujui otomatis karena pelelang diam"
            tone={(report.auto_approved_allocations ?? 0) > 0 ? "accent" : "default"}
          />
          <StatCard
            label="Batch Belum Terdistribusi Penuh"
            value={String(report.failed_batch_count ?? failedBatches.length)}
            hint="Sisa kg yang belum dapat mitra"
            tone={(report.failed_batch_count ?? failedBatches.length) > 0 ? "warning" : "default"}
          />
        </div>

        {failedBatches.length > 0 && (
          <div className="mt-4 overflow-x-auto rounded-2xl border border-amber-200 bg-white shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="border-b border-amber-100 bg-amber-50/60 text-xs uppercase tracking-wide text-amber-800">
                <tr>
                  <th className="px-3 py-2.5">Batch</th>
                  <th className="px-3 py-2.5">Grade</th>
                  <th className="px-3 py-2.5">Total</th>
                  <th className="px-3 py-2.5">Belum Teralokasi</th>
                  <th className="px-3 py-2.5">Alasan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100/70">
                {failedBatches.map((batch) => (
                  <tr key={batch.batch_id}>
                    <td className="px-3 py-2.5 font-semibold capitalize text-slate-800">
                      {batch.species}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{batch.grade}</td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-600">
                      {formatKg(batch.kg)}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums font-semibold text-amber-800">
                      {formatKg(batch.unallocated_kg)}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{batch.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-6">
        <h2 className="mb-3 font-sans text-xs font-bold uppercase tracking-wider text-slate-500">
          Piutang per Mitra
        </h2>
        {receivables.length === 0 ? (
          <p className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500">
            Belum ada piutang terbuka pada hari operasional ini.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Mitra</th>
                  <th className="px-3 py-2.5">Transaksi</th>
                  <th className="px-3 py-2.5">Terbayar</th>
                  <th className="px-3 py-2.5">Sisa Piutang</th>
                  <th className="px-3 py-2.5">Menunggak</th>
                  <th className="px-3 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {receivables.map((row) => (
                  <tr key={row.partner_id}>
                    <td className="px-3 py-2.5 font-semibold text-slate-800">{row.partner_name}</td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-600">{row.open_deals}</td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-600">
                      {formatRupiah(row.paid)}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums font-semibold text-slate-900">
                      {formatRupiah(row.outstanding)}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-600">
                      {row.overdue_amount > 0
                        ? `${formatRupiah(row.overdue_amount)} · ${row.overdue_deals} transaksi · ${row.overdue_days} hari`
                        : "—"}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          RECEIVABLE_STATUS_CLASS[row.status]
                        }`}
                      >
                        {RECEIVABLE_STATUS_LABEL[row.status]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
