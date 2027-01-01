import { getDb } from "../../db/client";
import { findAllocationForUpdate, findAllocationLines } from "../../db/repo/allocations";
import { logEvent } from "../../db/repo/events";
import type { OfferRecord } from "../../db/repo/mappers";
import type { AuditContext } from "../../shared/agent";
import { findOffers, insertOffers, type NewOfferRow } from "../../db/repo/offers";
import { findBatchesByIds } from "../../db/repo/batches";

import type { Executor } from "../../db/types";
import { enqueueNotification } from "../notifications/service";

import { ConflictError, NotFoundError } from "../../shared/errors";
import { assertPartnersWaReady } from "../partners/wa-readiness";
import { newId } from "../../shared/id";

import { offerMessage } from "./messages";
import { ensurePartnerOnboarding } from "../wa/onboarding";

import { OFFER_DEADLINE_MINUTES } from "./state";

export async function dispatchOffers(
  exec: Executor,
  allocationId: string,
  ctx?: AuditContext,
): Promise<OfferRecord[]> {
  const existing = await findOffers(exec, { allocationId });
  if (existing.length > 0) return existing;
  const items = await findAllocationLines(exec, allocationId);
  // Mode baileys: mitra tanpa nomor WhatsApp siap tidak boleh diberi offer "sent" yang
  // pesannya gagal permanen diam-diam — gagalkan eksplisit sebelum baris offer dibuat.
  await assertPartnersWaReady(
    exec,
    items.map((line) => line.partnerId),
  );
  const deadline = new Date(Date.now() + OFFER_DEADLINE_MINUTES * 60_000);
  const rows: NewOfferRow[] = items.map((line) => ({
    id: newId(),
    allocationId,
    batchId: line.batchId,
    partnerId: line.partnerId,
    kg: line.kg,
    pricePerKg: line.pricePerKg,
    status: "sent",
    deadlineAt: deadline,
  }));
  await insertOffers(exec, rows);
  const batches = await findBatchesByIds(
    exec,
    rows.map((row) => row.batchId),
  );
  const batchById = new Map(batches.map((batch) => [batch.id, batch]));
  for (const row of rows) {
    await ensurePartnerOnboarding(exec, row.partnerId);
    const batch = batchById.get(row.batchId);
    await enqueueNotification(exec, {
      partnerId: row.partnerId,
      text: offerMessage({
        offerId: row.id,
        species: batch?.species,
        grade: batch?.grade,
        kg: row.kg,
        pricePerKg: row.pricePerKg,
        deadlineAt: deadline,
      }),
      dedupeKey: `offer:${row.id}`,
    });
    await logEvent(exec, "offer.sent", row.id, row, ctx);
  }
  return findOffers(exec, { allocationId });
}

/** Kirim penawaran hanya untuk alokasi yang sudah approved (approval gate di server). */
export async function sendOffers(allocationId: string, ctx?: AuditContext): Promise<OfferRecord[]> {
  return getDb().transaction(async (tx) => {
    const alloc = await findAllocationForUpdate(tx, allocationId);
    if (!alloc) throw new NotFoundError("Alokasi tidak ditemukan.", "ALLOCATION_NOT_FOUND");
    if (alloc.status !== "approved") {
      throw new ConflictError(
        "Approval gate: alokasi belum di-approve pelelang, penawaran tidak dikirim.",
        "APPROVAL_GATE_LOCKED",
      );
    }
    return dispatchOffers(tx, allocationId, ctx);
  });
}
