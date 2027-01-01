import { Elysia } from "elysia";
import { requireRole } from "../lib/auth-guard";
import { ok } from "../lib/response";
import {
  listOwnDecisionStatuses,
  listPendingDecisions,
  pendingDecisionsMessage,
} from "../modules/wa/pending-decisions";

/**
 * Status keputusan yang menggantung, dibatasi peran di server.
 * Pelelang melihat seluruh keputusan stok dan harga yang menunggu dia.
 * Mitra hanya melihat nego, permintaan, dan penawaran miliknya sendiri,
 * tanpa batas harga pelelang, rencana alokasi, atau mitra lain.
 */
export const decisionsRoutes = new Elysia().get("/decisions/pending", async ({ request }) => {
  const actor = await requireRole(request.headers, ["pelelang", "mitra"]);
  if (actor.role === "mitra") {
    const result = await listOwnDecisionStatuses(actor.partnerId ?? "");
    return ok("Status keputusan mitra berhasil dimuat.", {
      role: actor.role,
      items: result.items.map((item) => ({
        kind: item.kind,
        species: item.species,
        grade: item.grade,
        kg: item.kg,
        price_per_kg: item.pricePerKg,
        subtotal: item.subtotal,
        waiting_for: item.waitingFor,
        message: item.message,
      })),
      message: result.message,
    });
  }

  const decisions = await listPendingDecisions(actor.userId);
  return ok("Daftar keputusan yang menunggu pelelang berhasil dimuat.", {
    role: actor.role,
    items: decisions.map((decision, index) => ({
      number: index + 1,
      kind: decision.kind,
      label: decision.label,
      partner_name: decision.partnerName,
      species: decision.species,
      grade: decision.grade,
      kg: decision.kg,
      price_per_kg: decision.pricePerKg,
      subtotal: decision.subtotal,
      waiting_minutes: decision.waitingMinutes,
      threshold_minutes: decision.thresholdMinutes,
      overdue: decision.overdue,
      held_kg: decision.heldKg,
      at_risk_kg: decision.atRiskKg,
      freshness_minutes: decision.freshnessMinutes,
      expires_at: decision.expiresAt.toISOString(),
      message: decision.line,
    })),
    message: pendingDecisionsMessage(decisions),
  });
});
