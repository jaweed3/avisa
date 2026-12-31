import type { AgentLogData, AgentRunRecord, DailyReport } from "../types/api";
import { formatDateTimeWib } from "./format";

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function reportDateSlug(): string {
  return new Date().toISOString().slice(0, 10);
}

export function exportDailyReportCsv(report: DailyReport): void {
  const rows = [
    ["Metrik", "Nilai"],
    ["Batch tercatat", String(report.batches)],
    ["Total kg", String(report.total_kg)],
    ["Dealt kg", String(report.dealt_kg)],
    ["Belum dialokasikan (kg)", String(report.unallocated_kg)],
    ["Absorption rate (%)", String(report.absorption_rate_pct)],
    ["Nilai transaksi (Rp)", String(report.total_value)],
    ["Sisa piutang (Rp)", String(report.outstanding_receivable)],
    ["Jumlah transaksi aktif", String(report.deals)],
    ["Offer ditolak", String(report.rejected_offers)],
    ["Offer kedaluwarsa", String(report.expired_offers)],
    ["Rata-rata kecepatan alokasi (mnt)", String(report.allocation_speed_minutes)],
    ["Avg diff vs kemarin (Rp/kg)", String(report.avg_diff_vs_yesterday)],
    ["Avg diff vs tengkulak (Rp/kg)", String(report.avg_diff_vs_tengkulak)],
    ["Offer tanpa approval", String(report.unapproved_offers_sent)],
  ];
  const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n");
  triggerDownload(
    new Blob([csv], { type: "text/csv;charset=utf-8;" }),
    `avisa-laporan-${reportDateSlug()}.csv`,
  );
}

/**
 * Ekspor laporan harian ke workbook Excel (.xlsx) 3 sheet yang ramah pengguna non-teknis.
 * Memisahkan metrik bisnis (`Ringkasan Harian`, `Batch Gagal`) dari log teknis (`Jejak Agen AI`).
 * Di-import dinamis agar bundle awal tetap ramping.
 */
export async function exportDailyReportXlsx(
  report: DailyReport,
  agentRuns: AgentRunRecord[],
  agentLog: AgentLogData | null,
): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Avisa TPI";
  workbook.created = new Date();

  const headerFill = {
    type: "pattern" as const,
    pattern: "solid" as const,
    fgColor: { argb: "FF0B4F8A" },
  };
  const headerFont = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };

  // Sheet 1: Ringkasan Harian
  const summarySheet = workbook.addWorksheet("Ringkasan Harian");
  summarySheet.columns = [
    { header: "Metrik", key: "metric", width: 38 },
    { header: "Nilai", key: "value", width: 22 },
    { header: "Satuan / Keterangan", key: "unit", width: 28 },
  ];
  summarySheet.getRow(1).font = headerFont;
  summarySheet.getRow(1).fill = headerFill;
  summarySheet.getRow(1).alignment = { vertical: "middle" };
  summarySheet.getRow(1).height = 24;

  const metrics: Array<{ metric: string; value: number; unit: string; numFmt: string }> = [
    { metric: "Batch tercatat", value: report.batches, unit: "batch", numFmt: "#,##0" },
    { metric: "Total berat masuk", value: report.total_kg, unit: "kg", numFmt: "#,##0.##" },
    { metric: "Berat terkunci / terjual", value: report.dealt_kg, unit: "kg", numFmt: "#,##0.##" },
    {
      metric: "Belum dialokasikan",
      value: report.unallocated_kg,
      unit: "kg",
      numFmt: "#,##0.##",
    },
    {
      metric: "Tingkat serapan stok",
      value: report.absorption_rate_pct,
      unit: "% stok aktif",
      numFmt: '#,##0.##"%"',
    },
    {
      metric: "Nilai transaksi aktif",
      value: report.total_value,
      unit: "Rupiah",
      numFmt: '"Rp "#,##0',
    },
    {
      metric: "Sisa piutang terbuka",
      value: report.outstanding_receivable,
      unit: "Rupiah",
      numFmt: '"Rp "#,##0',
    },
    { metric: "Jumlah transaksi aktif", value: report.deals, unit: "transaksi", numFmt: "#,##0" },
    { metric: "Penawaran ditolak", value: report.rejected_offers, unit: "offer", numFmt: "#,##0" },
    {
      metric: "Penawaran kedaluwarsa",
      value: report.expired_offers,
      unit: "offer",
      numFmt: "#,##0",
    },
    {
      metric: "Rata-rata kecepatan alokasi",
      value: report.allocation_speed_minutes,
      unit: "menit",
      numFmt: "#,##0.##",
    },
    {
      metric: "Selisih rata-rata vs kemarin",
      value: report.avg_diff_vs_yesterday,
      unit: "Rp / kg",
      numFmt: '"Rp "#,##0',
    },
    {
      metric: "Selisih rata-rata vs tengkulak",
      value: report.avg_diff_vs_tengkulak,
      unit: "Rp / kg",
      numFmt: '"Rp "#,##0',
    },
    {
      metric: "Offer dikirim tanpa approval",
      value: report.unapproved_offers_sent,
      unit: "offer (target: 0)",
      numFmt: "#,##0",
    },
    {
      metric: "Alokasi auto-approve",
      value: report.auto_approved_allocations ?? 0,
      unit: "alokasi",
      numFmt: "#,##0",
    },
  ];

  for (const item of metrics) {
    const row = summarySheet.addRow({
      metric: item.metric,
      value: item.value,
      unit: item.unit,
    });
    row.getCell("value").numFmt = item.numFmt;
    row.getCell("value").alignment = { horizontal: "right" };
  }
  summarySheet.addRow({});
  summarySheet.addRow({
    metric: "Diekspor pada",
    value: formatDateTimeWib(new Date().toISOString()),
    unit: "WIB (Asia/Jakarta)",
  });

  // Sheet 2: Batch Gagal / Belum Teralokasi
  const failedSheet = workbook.addWorksheet("Batch Gagal");
  failedSheet.columns = [
    { header: "ID Batch", key: "batch_id", width: 38 },
    { header: "Jenis Ikan", key: "species", width: 18 },
    { header: "Grade", key: "grade", width: 10 },
    { header: "Berat Awal (kg)", key: "kg", width: 16 },
    { header: "Belum Teralokasi (kg)", key: "unallocated_kg", width: 22 },
    { header: "Alasan", key: "reason", width: 42 },
  ];
  failedSheet.getRow(1).font = headerFont;
  failedSheet.getRow(1).fill = headerFill;
  failedSheet.getRow(1).height = 24;

  const failedList = report.failed_batches ?? [];
  if (failedList.length === 0) {
    failedSheet.addRow({
      batch_id: "-",
      species: "Tidak ada batch gagal hari ini",
      grade: "-",
      kg: 0,
      unallocated_kg: 0,
      reason: "Seluruh batch aktif berhasil diproses atau belum melewati tenggat.",
    });
  } else {
    for (const item of failedList) {
      const row = failedSheet.addRow(item);
      row.getCell("kg").numFmt = "#,##0.##";
      row.getCell("unallocated_kg").numFmt = "#,##0.##";
    }
  }

  // Sheet 3: Jejak Agen AI (terpisah dari data bisnis)
  const traceSheet = workbook.addWorksheet("Jejak Agen AI");
  traceSheet.columns = [
    { header: "Run ID", key: "run_id", width: 20 },
    { header: "Step", key: "step", width: 8 },
    { header: "Tool", key: "tool", width: 22 },
    { header: "Ringkasan / Thinking", key: "thinking", width: 40 },
    { header: "Output", key: "output", width: 46 },
    { header: "Waktu (WIB)", key: "created_at", width: 20 },
  ];
  traceSheet.getRow(1).font = headerFont;
  traceSheet.getRow(1).fill = headerFill;
  traceSheet.getRow(1).height = 24;

  const traces = agentLog?.trace ?? [];
  if (traces.length === 0) {
    traceSheet.addRow({
      run_id: agentRuns[0]?.id ?? "-",
      step: 0,
      tool: "-",
      thinking: "Belum ada jejak eksekusi agen pada run yang dipilih.",
      output: "-",
      created_at: "-",
    });
  } else {
    for (const row of traces) {
      traceSheet.addRow({
        run_id: row.run_id,
        step: row.step,
        tool: row.tool,
        thinking: row.thinking ?? "-",
        output: row.output,
        created_at: formatDateTimeWib(row.created_at),
      });
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  triggerDownload(
    new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    `avisa-laporan-${reportDateSlug()}.xlsx`,
  );
}
