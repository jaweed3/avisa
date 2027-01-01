import { getDb } from "../../db/client";
import {
  findActiveWaitlistForPartner,
  findPartnerRequest,
  findQuotedRequestsAfter,
  insertPartnerRequest,
  updatePartnerRequest,
  type PartnerRequestRecord,
} from "../../db/repo/requests";
import { logEvent } from "../../db/repo/events";
import { lockPartnerRows } from "../../db/repo/partners";
import type { AuditContext } from "../../shared/agent";
import { newId } from "../../shared/id";
import type { Grade } from "../../shared/schemas";
import { formatKg, formatRupiah } from "../offers/messages";
import {
  EPSILON,
  REQUEST_QUOTE_MINUTES,
  WAITLIST_OFFER_MINUTES,
  alternativesFor,
  canonicalSpecies,
  loadAvailability,
  quoteMessage,
  selectLines,
  summarizeLines,
  type PartnerRequestQuote,
  type PartnerRequestQuoteInput,
  type QuoteLine,
} from "./availability";

export async function quotePartnerRequestInternal(
  partnerId: string,
  input: PartnerRequestQuoteInput,
  now: Date = new Date(),
  ctx?: AuditContext,
): Promise<PartnerRequestQuote> {
  return getDb().transaction(async (tx) => {
    await lockPartnerRows(tx);
    // Antrean lama yang cocok didahulukan: stok yang baru bebas ditahan untuk
    // mereka sebelum permintaan langsung baru dihitung, supaya tidak menyerobot.
    const availability = await loadAvailability(tx, partnerId, now);
    const species = canonicalSpecies(input.species, availability.batches);
    const grades: Grade[] = input.grade ? [input.grade] : ["A", "B"];
    const options = grades.map((grade) => ({
      grade,
      lines: selectLines(availability, species, grade, input.kg, input.proposedPricePerKg, now),
    }));
    options.sort((a, b) => summarizeLines(b.lines).kg - summarizeLines(a.lines).kg);
    const chosen = options[0] ?? { grade: input.grade ?? "A", lines: [] as QuoteLine[] };
    const summary = summarizeLines(chosen.lines);
    const alternatives = alternativesFor(availability, species, chosen.grade, input.kg, now);
    const ownMatched = (await findActiveWaitlistForPartner(tx, partnerId, now)).find(
      (entry) => entry.species === species && entry.status === "matched" && entry.matchedRequestId,
    );
    if (ownMatched?.matchedRequestId) {
      const matchedRequest = await findPartnerRequest(tx, ownMatched.matchedRequestId);
      if (
        matchedRequest &&
        (matchedRequest.status === "hold" || matchedRequest.status === "quoted")
      ) {
        return {
          request: matchedRequest,
          alternatives,
          capacityFreeKg: availability.capacityFreeKg,
          message:
            matchedRequest.status === "hold"
              ? `Siap Pak/Bu, ${species} grade ${matchedRequest.grade} ${formatKg(matchedRequest.fulfilledKg)} ` +
                "dari antrean Bapak/Ibu sudah saya tahan dan sedang menunggu keputusan pelelang. " +
                "Nanti saya kabari begitu ada jawaban ya."
              : `Kabar baik Pak/Bu, dari antrean Bapak/Ibu baru bisa saya penuhi ` +
                `${formatKg(matchedRequest.fulfilledKg)} ${species} grade ${matchedRequest.grade} ` +
                `di ${formatRupiah(matchedRequest.pricePerKg)}/kg, subtotalnya *${formatRupiah(matchedRequest.subtotal)}*. ` +
                `Saya tahan ${WAITLIST_OFFER_MINUTES} menit, balas *AMBIL* kalau mau ambil sebagian ini ya.`,
        };
      }
    }
    const belowFloor =
      input.proposedPricePerKg !== undefined &&
      chosen.lines.some((line) => input.proposedPricePerKg! < line.floor);

    const existing = (await findQuotedRequestsAfter(tx, partnerId, now)).find(
      (row) =>
        row.species === species &&
        row.grade === chosen.grade &&
        Math.abs(row.requestedKg - input.kg) <= EPSILON &&
        row.proposedPricePerKg === (input.proposedPricePerKg ?? null),
    );
    const message = quoteMessage({
      species,
      grade: chosen.grade,
      requestedKg: input.kg,
      fulfilledKg: summary.kg,
      pricePerKg: summary.pricePerKg,
      subtotal: summary.subtotal,
      proposedPricePerKg: input.proposedPricePerKg,
      capacityFreeKg: availability.capacityFreeKg,
      alternatives,
    });
    const existingIsCurrent =
      existing !== undefined &&
      Math.abs(existing.fulfilledKg - summary.kg) <= EPSILON &&
      existing.pricePerKg === summary.pricePerKg &&
      existing.subtotal === summary.subtotal &&
      existing.belowFloor === belowFloor;
    if (existing && existingIsCurrent)
      return {
        request: existing,
        alternatives,
        capacityFreeKg: availability.capacityFreeKg,
        message,
      };

    const request: PartnerRequestRecord = {
      id: newId(),
      partnerId,
      species,
      grade: chosen.grade,
      requestedKg: input.kg,
      fulfilledKg: summary.kg,
      pricePerKg: summary.pricePerKg,
      subtotal: summary.subtotal,
      proposedPricePerKg: input.proposedPricePerKg ?? null,
      belowFloor,
      status: "quoted",
      source: "direct",
      waitlistId: null,
      quoteExpiresAt: new Date(now.getTime() + REQUEST_QUOTE_MINUTES * 60_000),
      holdExpiresAt: null,
      decidedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    if (existing) {
      await updatePartnerRequest(tx, existing.id, { status: "expired", decidedAt: now }, now);
    }
    await insertPartnerRequest(
      tx,
      request,
      chosen.lines.map((line) => ({
        id: newId(),
        batchId: line.batch.id,
        kg: line.kg,
        pricePerKg: line.pricePerKg,
      })),
    );
    await logEvent(tx, "partner_request.quoted", request.id, request, ctx);
    return { request, alternatives, capacityFreeKg: availability.capacityFreeKg, message };
  });
}
