import { getDb } from "../../db/client";
import { logEvent } from "../../db/repo/events";
import { findPartner, lockPartnerRows } from "../../db/repo/partners";
import {
  findActivePartnerRequests,
  findPartnerRequestForUpdate,
  findPartnerWaitlistForUpdate,
  updatePartnerRequest,
  updatePartnerWaitlist,
  type PartnerRequestRecord,
} from "../../db/repo/requests";
import { cancelRequestDecidePendings } from "../../db/repo/wa";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import type { AuditContext } from "../../shared/agent";
import { enqueueNotification } from "../notifications/service";
import { formatKg } from "../offers/messages";

export interface CancelPartnerRequestResult {
  request: PartnerRequestRecord;
  message: string;
}

/** Batalkan quote/hold permintaan langsung milik mitra; stok lepas ke antrean berikutnya. */
export async function cancelPartnerRequest(
  partnerId: string,
  speciesRaw?: string,
  now: Date = new Date(),
  ctx?: AuditContext,
  opts: { dryRun?: boolean } = {},
): Promise<CancelPartnerRequestResult | null> {
  const active = await findActivePartnerRequests(getDb(), partnerId, now);
  const species = speciesRaw?.toLowerCase();
  const candidates = active.filter(
    (request) =>
      !species ||
      request.species.toLowerCase().includes(species) ||
      species.includes(request.species.toLowerCase()),
  );
  const candidate = candidates[0];
  if (!candidate) return null;
  if (opts.dryRun) {
    return {
      request: candidate,
      message: `Permintaan ${candidate.species} grade ${candidate.grade} ${formatKg(candidate.fulfilledKg)} aktif.`,
    };
  }
  return getDb().transaction(async (tx) => {
    await lockPartnerRows(tx);
    const request = await findPartnerRequestForUpdate(tx, candidate.id);
    if (!request || (request.status !== "quoted" && request.status !== "hold")) return null;
    const partner = await findPartner(tx, partnerId);
    const wasHold = request.status === "hold";
    await updatePartnerRequest(tx, request.id, { status: "cancelled", decidedAt: now }, now);
    await cancelRequestDecidePendings(tx, request.id, now);
    if (request.waitlistId) {
      const entry = await findPartnerWaitlistForUpdate(tx, request.waitlistId);
      if (entry && entry.status === "matched") {
        await updatePartnerWaitlist(
          tx,
          entry.id,
          { status: "cancelled", matchedRequestId: null, notBefore: null },
          now,
        );
      }
    }
    if (wasHold) {
      await enqueueNotification(tx, {
        partnerId: PELELANG_ID,
        text:
          `Untuk Bapak/Ibu pelelang: permintaan ${partner?.name ?? partnerId} ` +
          `${request.species} grade ${request.grade} ${formatKg(request.fulfilledKg)} ` +
          "dibatalkan mitranya, jadi tahanannya saya lepas ya. Tidak perlu keputusan lagi.",
        dedupeKey: `request-cancelled-pelelang:${request.id}`,
      });
    }
    await logEvent(tx, "partner_request.cancelled", request.id, { species: request.species }, ctx);
    return {
      request: { ...request, status: "cancelled" as const, decidedAt: now },
      message:
        `Baik Pak/Bu, permintaan ${request.species} grade ${request.grade} ` +
        `${formatKg(request.fulfilledKg)} sudah saya batalkan. ` +
        (wasHold
          ? "Tahanannya saya lepas dan saya carikan ke antrean berikutnya ya."
          : "Kalau nanti butuh lagi, kabari saya saja ya."),
    };
  });
}
