import { getDb } from "../../db/client";
import {
  insertAllocation,
  insertAllocationLines,
  sumCommittedKgByBatch,
} from "../../db/repo/allocations";
import { findBatch, lockBatchRow, updateBatchGrade } from "../../db/repo/batches";
import { logEvent } from "../../db/repo/events";
import {
  findCriticalBatchAlertForUpdate,
  updateCriticalBatchAlert,
  type CriticalBatchAlertRecord,
} from "../../db/repo/initiative";
import { findActiveOffers } from "../../db/repo/offers";
import { findPartner, lockPartnerRows } from "../../db/repo/partners";
import { findWaitingWaitlist } from "../../db/repo/requests";
import { cancelRescuePendings } from "../../db/repo/wa";
import type { AuditContext } from "../../shared/agent";
import { ConflictError, NotFoundError } from "../../shared/errors";
import { newId } from "../../shared/id";
import { remainingMinutes } from "../allocation/freshness";
import { dispatchOffers } from "../offers/dispatch";
import { freeCapacityKg, usedPartnerCapacity } from "../partners/capacity";
import { EPSILON } from "./critical-options";

export interface DecideCriticalBatchResult {
  status: "approved" | "rejected";
  alert: CriticalBatchAlertRecord;
  offerId: string | null;
  partnerName: string;
  kg: number;
  pricePerKg: number;
  subtotal: number;
}

/**
 * Keputusan LPI atas alert batch kritis. YA menerbitkan penawaran ke mitra
 * pilihan lewat alokasi approved dan dispatch yang sudah ada; deal baru
 * terkunci bila mitra menerima penawaran itu. TIDAK tidak mengubah stok.
 */
export async function decideCriticalBatchAlert(
  alertId: string,
  decision: "accept" | "reject",
  now: Date = new Date(),
  ctx?: AuditContext,
): Promise<DecideCriticalBatchResult> {
  return getDb().transaction(async (tx) => {
    await lockPartnerRows(tx);
    const alert = await findCriticalBatchAlertForUpdate(tx, alertId);
    if (!alert) throw new NotFoundError("Alert batch kritis tidak ditemukan.", "NOT_FOUND");
    if (alert.status !== "pending" || alert.expiresAt <= now) {
      throw new ConflictError(
        "Pilihan penyelamatan itu sudah tidak menunggu keputusan lagi.",
        "INVALID_STATE_TRANSITION",
      );
    }
    const partner = await findPartner(tx, alert.partnerId);
    const partnerName = partner?.name ?? alert.partnerId;
    if (decision === "reject") {
      await updateCriticalBatchAlert(tx, alert.id, { status: "rejected", decidedAt: now }, now);
      await cancelRescuePendings(tx, alert.id, now);
      await logEvent(
        tx,
        "initiative.critical_batch_rejected",
        alert.id,
        { trigger: "critical_batch", batchId: alert.batchId },
        ctx,
      );
      return {
        status: "rejected" as const,
        alert: { ...alert, status: "rejected" as const, decidedAt: now },
        offerId: null,
        partnerName,
        kg: alert.kg,
        pricePerKg: alert.pricePerKg,
        subtotal: alert.subtotal,
      };
    }

    await lockBatchRow(tx, alert.batchId);
    const batch = await findBatch(tx, alert.batchId);
    if (!batch) throw new NotFoundError("Batch tidak ditemukan.", "BATCH_NOT_FOUND");
    if (
      batch.status === "expired" ||
      batch.status === "draft" ||
      remainingMinutes(batch, now) <= 0 ||
      (batch.boundPartnerId !== null && batch.boundPartnerId !== alert.partnerId)
    ) {
      throw new ConflictError("Batch kritis sudah berubah.", "INVALID_STATE_TRANSITION");
    }
    if (alert.waitlistId) {
      const waitlist = (await findWaitingWaitlist(tx, now)).find(
        (entry) => entry.id === alert.waitlistId,
      );
      if (!waitlist) {
        throw new ConflictError("Antrean mitra pilihan sudah berubah.", "INVALID_STATE_TRANSITION");
      }
    }
    const committed = await sumCommittedKgByBatch(tx, [batch.id]);
    const freeKg = Math.max(0, batch.kg - (committed.get(batch.id) ?? 0));
    if (freeKg + EPSILON < alert.kg) {
      throw new ConflictError("Sisa stok batch kritis sudah berubah.", "INSUFFICIENT_STOCK");
    }
    if (!partner) throw new NotFoundError("Mitra tidak ditemukan.", "PARTNER_NOT_FOUND");
    const used = await usedPartnerCapacity(tx, { now });
    if (alert.kg > freeCapacityKg(partner.capacityKg, used.get(partner.id) ?? 0) + EPSILON) {
      throw new ConflictError("Kapasitas mitra pilihan sudah berubah.", "CAPACITY_EXCEEDED");
    }
    if (alert.downgrade) {
      if (batch.grade !== "A") {
        throw new ConflictError("Batch sudah tidak grade A.", "INVALID_STATE_TRANSITION");
      }
      const activeOffers = await findActiveOffers(tx);
      if (activeOffers.some((offer) => offer.batchId === batch.id)) {
        throw new ConflictError(
          "Batch sudah punya penawaran aktif, turun grade tidak dijalankan.",
          "INVALID_STATE_TRANSITION",
        );
      }
      await updateBatchGrade(tx, batch.id, "B");
      await logEvent(tx, "batch.downgraded", batch.id, { from: "A", to: "B" }, ctx);
    }
    const allocationId = newId();
    await insertAllocation(tx, { id: allocationId, status: "approved", approvedAt: now });
    await insertAllocationLines(tx, [
      {
        id: newId(),
        allocationId,
        batchId: batch.id,
        partnerId: partner.id,
        kg: alert.kg,
        pricePerKg: alert.pricePerKg,
        yesterdayPrice: partner.yesterdayPrice,
        tengkulakPrice: partner.tengkulakPrice,
        reason: `Penyelamatan batch kritis ${batch.species}, disetujui pelelang lewat WhatsApp.`,
      },
    ]);
    const offers = await dispatchOffers(tx, allocationId, ctx);
    const offer = offers[0];
    if (!offer)
      throw new ConflictError(
        "Penawaran penyelamatan gagal diterbitkan.",
        "INVALID_STATE_TRANSITION",
      );
    await updateCriticalBatchAlert(
      tx,
      alert.id,
      { status: "approved", decidedAt: now, offerId: offer.id },
      now,
    );
    await cancelRescuePendings(tx, alert.id, now);
    await logEvent(
      tx,
      "initiative.critical_batch_approved",
      alert.id,
      {
        trigger: "critical_batch",
        batchId: batch.id,
        offerId: offer.id,
        partnerId: partner.id,
        kg: alert.kg,
        pricePerKg: alert.pricePerKg,
        downgrade: alert.downgrade,
        belowFloor: alert.belowFloor,
      },
      ctx,
    );
    return {
      status: "approved" as const,
      alert: { ...alert, status: "approved" as const, decidedAt: now, offerId: offer.id },
      offerId: offer.id,
      partnerName,
      kg: alert.kg,
      pricePerKg: alert.pricePerKg,
      subtotal: alert.subtotal,
    };
  });
}
