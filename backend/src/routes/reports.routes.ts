import { Elysia } from "elysia";
import { requireRole } from "../lib/auth-guard";
import { ok } from "../lib/response";
import { serializeFailedBatch } from "../lib/serializers";
import { dailyReport } from "../modules/reporting/service";

export const reportsRoutes = new Elysia().get("/reports/daily", async ({ request }) => {
  await requireRole(request.headers, ["pelelang"]);
  const report = await dailyReport();
  return ok("Laporan harian berhasil dimuat.", {
    batches: report.batches,
    total_kg: report.totalKg,
    dealt_kg: report.dealtKg,
    unallocated_kg: report.unallocatedKg,
    total_value: report.totalValue,
    outstanding_receivable: report.outstandingReceivable,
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
  });
});
