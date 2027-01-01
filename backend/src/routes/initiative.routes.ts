import { Elysia } from "elysia";
import { auditContext } from "../lib/audit";
import { requireRole } from "../lib/auth-guard";
import { ok } from "../lib/response";
import { scanCriticalBatches } from "../modules/initiative/critical-batch";

/**
 * Trigger inisiatif batch kritis. Scheduler memanggil service yang sama;
 * endpoint ini untuk agent pelelang yang diminta mengecek sisa kritis.
 * Alert tidak menahan stok dan tidak menerbitkan offer sebelum LPI YA.
 */
export const initiativeRoutes = new Elysia().post(
  "/initiative/critical-batch/scan",
  async ({ request }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const result = await scanCriticalBatches({}, auditContext(request, actor));
    return ok("Pemeriksaan batch kritis selesai.", {
      alerts: result.alerts.map(({ alert, batch, option, backup, message }) => ({
        id: alert.id,
        batch_id: alert.batchId,
        species: batch.species,
        grade: batch.grade,
        free_kg: alert.freeKg,
        remaining_minutes: alert.remainingMinutes,
        partner_id: alert.partnerId,
        partner_name: option.partner.name,
        kg: alert.kg,
        price_per_kg: alert.pricePerKg,
        subtotal: alert.subtotal,
        downgrade: alert.downgrade,
        below_floor: alert.belowFloor,
        backup_partner_name: backup?.partner.name ?? null,
        status: alert.status,
        message,
      })),
      scanned: result.scanned,
      skipped: result.skipped,
    });
  },
);
