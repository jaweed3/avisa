import { Elysia } from "elysia";
import { auditContext } from "../lib/audit";
import { requireRole } from "../lib/auth-guard";
import { ok } from "../lib/response";
import { serializeFailedBatch } from "../lib/serializers";
import type { ReceivableRow } from "../modules/deals/aging";
import { closeDay, getDayReport, type DailyReport } from "../modules/reporting/service";

function serializeReceivable(row: ReceivableRow) {
  return {
    partner_id: row.partnerId,
    partner_name: row.partnerName,
    open_deals: row.openDeals,
    receivable: row.receivable,
    paid: row.paid,
    outstanding: row.outstanding,
    overdue_amount: row.overdueAmount,
    overdue_deals: row.overdueDeals,
    overdue_days: row.overdueDays,
    status: row.status,
  };
}

function serializeDailyReport(report: DailyReport) {
  return {
    report_date: report.reportDate,
    closed: report.closed,
    closed_at: report.closedAt ? report.closedAt.toISOString() : null,
    batches: report.batches,
    total_kg: report.totalKg,
    dealt_kg: report.dealtKg,
    unallocated_kg: report.unallocatedKg,
    total_value: report.totalValue,
    outstanding_receivable: report.outstandingReceivable,
    total_outstanding_receivable: report.totalOutstandingReceivable,
    deals: report.deals,
    expired_offers: report.expiredOffers,
    rejected_offers: report.rejectedOffers,
    allocation_speed_minutes: report.allocationSpeedMinutes,
    absorption_rate_pct: report.absorptionRatePct,
    avg_diff_vs_yesterday: report.avgDiffVsYesterday,
    avg_diff_vs_tengkulak: report.avgDiffVsTengkulak,
    unapproved_offers_sent: report.unapprovedOffersSent,
    auto_approved_allocations: report.autoApprovedAllocations,
    failed_batch_count: report.failedBatches.length,
    failed_batches: report.failedBatches.map(serializeFailedBatch),
    receivables: report.receivables.map(serializeReceivable),
  };
}

export const reportsRoutes = new Elysia()
  .get("/reports/daily", async ({ request }) => {
    await requireRole(request.headers, ["pelelang"]);
    const date = new URL(request.url).searchParams.get("date") ?? undefined;
    const report = await getDayReport({ dateKey: date });
    return ok("Laporan harian berhasil dimuat.", serializeDailyReport(report));
  })
  .post("/reports/daily/close", async ({ request }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const report = await closeDay(new Date(), auditContext(request, actor));
    return ok("Hari operasional ditutup; laporan tersimpan.", serializeDailyReport(report));
  });
