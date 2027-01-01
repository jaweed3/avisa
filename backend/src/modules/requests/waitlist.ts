import { getDb } from "../../db/client";
import { lockBatchRow } from "../../db/repo/batches";
import { logEvent } from "../../db/repo/events";
import { findPartner, lockPartnerRows } from "../../db/repo/partners";
import {
  findActiveWaitlistForPartner,
  findActiveWaitlistForPartnerSpecies,
  findExpiredWaitlist,
  findPartnerRequest,
  findPartnerRequestForUpdate,
  findPartnerWaitlist,
  findPartnerWaitlistForUpdate,
  findRecentDirectQuotes,
  findWaitingWaitlist,
  insertPartnerRequest,
  insertPartnerWaitlist,
  updatePartnerRequest,
  updatePartnerWaitlist,
  type PartnerRequestRecord,
  type PartnerWaitlistRecord,
} from "../../db/repo/requests";
import { cancelRequestDecidePendings } from "../../db/repo/wa";
import type { Executor } from "../../db/types";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import type { AuditContext } from "../../shared/agent";
import { newId } from "../../shared/id";
import type { Grade } from "../../shared/schemas";
import { enqueueNotification } from "../notifications/service";
import { formatKg, formatRupiah } from "../offers/messages";
import { jakartaDayRange } from "../partners/capacity";
import {
  EPSILON,
  REQUEST_HOLD_MINUTES,
  WAITLIST_OFFER_MINUTES,
  canonicalSpecies,
  loadAvailability,
  selectLines,
  summarizeLines,
} from "./availability";
import { enqueueHoldDecision, stockSignature } from "./hold";

export interface JoinWaitlistInput {
  species: string;
  kg: number;
  grade?: Grade;
  proposedPricePerKg?: number;
  maxPricePerKg?: number;
}

export interface WaitlistResult {
  waitlist: PartnerWaitlistRecord | null;
  message: string;
  matched: boolean;
}

function waitlistFish(entry: PartnerWaitlistRecord): string {
  return entry.grade ? `${entry.species} grade ${entry.grade}` : entry.species;
}

/**
 * Catat atau koreksi antrean tunggu mitra untuk hari operasional yang sama.
 * Antrean yang sama tidak dobel: kilo adalah sisa yang masih diminta.
 */
export async function joinPartnerWaitlist(
  partnerId: string,
  input: JoinWaitlistInput,
  now: Date = new Date(),
  ctx?: AuditContext,
): Promise<WaitlistResult> {
  const entry = await getDb().transaction(async (tx) => {
    await lockPartnerRows(tx);
    const availability = await loadAvailability(tx, partnerId, now);
    const species = canonicalSpecies(input.species, availability.batches);
    const expiresAt = jakartaDayRange(now).end;
    const existing = await findActiveWaitlistForPartnerSpecies(tx, partnerId, species, now);
    if (existing) {
      if (existing.status === "matched") return existing;
      const alreadyFulfilled = Math.max(0, existing.requestedKg - existing.remainingKg);
      await updatePartnerWaitlist(
        tx,
        existing.id,
        {
          grade: input.grade ?? existing.grade,
          requestedKg: alreadyFulfilled + input.kg,
          remainingKg: input.kg,
          proposedPricePerKg: input.proposedPricePerKg ?? existing.proposedPricePerKg,
          maxPricePerKg: input.maxPricePerKg ?? existing.maxPricePerKg,
          lastStockSignature: null,
          notBefore: null,
          expiresAt,
        },
        now,
      );
      const updated = await findPartnerWaitlist(tx, existing.id);
      await logEvent(tx, "partner_waitlist.updated", existing.id, updated, ctx);
      return updated!;
    }
    const row = {
      id: newId(),
      partnerId,
      species,
      grade: input.grade ?? null,
      requestedKg: input.kg,
      remainingKg: input.kg,
      proposedPricePerKg: input.proposedPricePerKg ?? null,
      maxPricePerKg: input.maxPricePerKg ?? null,
      status: "waiting" as const,
      matchedRequestId: null,
      lastStockSignature: null,
      notBefore: null,
      expiresAt,
      createdAt: now,
      updatedAt: now,
    };
    await insertPartnerWaitlist(tx, row);
    const inserted = await findPartnerWaitlist(tx, row.id);
    await logEvent(tx, "partner_waitlist.joined", row.id, inserted, ctx);
    return inserted!;
  });
  const matched = await matchPartnerWaitlist(now, {}, ctx);
  const fresh = (await findPartnerWaitlist(getDb(), entry.id)) ?? entry;
  const isMatched = fresh.status === "matched" || matched.includes(fresh.matchedRequestId ?? "");
  const priceText =
    fresh.proposedPricePerKg !== null
      ? ` di usulan ${formatRupiah(fresh.proposedPricePerKg)}/kg`
      : fresh.maxPricePerKg !== null
        ? ` dengan harga maksimal ${formatRupiah(fresh.maxPricePerKg)}/kg`
        : "";
  const correctionBlocked =
    isMatched &&
    (Math.abs(input.kg - fresh.remainingKg) > EPSILON ||
      (input.grade !== undefined && input.grade !== fresh.grade) ||
      (input.proposedPricePerKg !== undefined &&
        input.proposedPricePerKg !== fresh.proposedPricePerKg) ||
      (input.maxPricePerKg !== undefined && input.maxPricePerKg !== fresh.maxPricePerKg));
  return {
    waitlist: fresh,
    matched: isMatched,
    message: correctionBlocked
      ? `Maaf Pak/Bu, antrean ${waitlistFish(fresh)} ${formatKg(fresh.remainingKg)} sedang ` +
        "ditahan atau ditawarkan, jadi koreksinya belum saya catat supaya tidak tertukar. " +
        "Kalau mau mengubahnya, balas *BATAL ANTRE* dulu ya, lalu sebutkan antrean barunya."
      : isMatched
        ? `Siap Pak/Bu, antrean ${waitlistFish(fresh)} ${formatKg(fresh.remainingKg)} sudah saya catat ` +
          "dan ternyata ada yang cocok, jatahnya sedang saya tahan. Kabarnya saya kirim di pesan berikutnya ya."
        : `Siap Pak/Bu, antrean ${waitlistFish(fresh)} ${formatKg(fresh.remainingKg)}${priceText} ` +
          "sudah saya catat untuk hari ini. Bapak/Ibu tidak perlu bertanya lagi, " +
          "saya kabari begitu ada yang cocok. Kalau tidak jadi, balas *BATAL ANTRE* ya.",
  };
}

/** Balasan ANTRI sesudah quote kosong atau kurang: antrekan sisa yang belum terpenuhi. */
export async function joinWaitlistFromLatestQuote(
  partnerId: string,
  now: Date = new Date(),
  ctx?: AuditContext,
): Promise<WaitlistResult> {
  const quotes = await findRecentDirectQuotes(
    getDb(),
    partnerId,
    new Date(now.getTime() - 60_000),
    now,
  );
  const quote = quotes.find((row) => row.fulfilledKg < row.requestedKg);
  if (!quote) {
    return {
      waitlist: null,
      matched: false,
      message:
        "Maaf Pak/Bu, belum ada permintaan yang bisa saya antrekan. " +
        "Sebutkan ikan dan kilonya ya, saya cekkan dulu.",
    };
  }
  return joinPartnerWaitlist(
    partnerId,
    {
      species: quote.species,
      kg: quote.requestedKg - quote.fulfilledKg,
      grade: quote.grade as Grade,
      proposedPricePerKg: quote.proposedPricePerKg ?? undefined,
    },
    now,
    ctx,
  );
}

async function cancelMatchedRequestInTx(
  tx: Executor,
  entry: PartnerWaitlistRecord,
  now: Date,
  opts: { notifyPelelang?: boolean; partnerName?: string } = {},
): Promise<void> {
  if (!entry.matchedRequestId) return;
  const request = await findPartnerRequestForUpdate(tx, entry.matchedRequestId);
  if (!request || (request.status !== "quoted" && request.status !== "hold")) return;
  const wasHold = request.status === "hold";
  await updatePartnerRequest(tx, request.id, { status: "cancelled", decidedAt: now }, now);
  await cancelRequestDecidePendings(tx, request.id, now);
  if (wasHold && opts.notifyPelelang) {
    await enqueueNotification(tx, {
      partnerId: PELELANG_ID,
      text:
        `Untuk Bapak/Ibu pelelang: permintaan ${opts.partnerName ?? request.partnerId} ` +
        `${request.species} grade ${request.grade} ${formatKg(request.fulfilledKg)} ` +
        "dibatalkan mitranya, jadi tahanannya saya lepas ya. Tidak perlu keputusan lagi.",
      dedupeKey: `request-cancelled-pelelang:${request.id}`,
    });
  }
}

/** Mitra membatalkan antrean, termasuk tawaran atau tahanan yang sedang berjalan. */
export async function cancelPartnerWaitlist(
  partnerId: string,
  speciesRaw?: string,
  now: Date = new Date(),
  ctx?: AuditContext,
): Promise<WaitlistResult> {
  const result = await getDb().transaction(async (tx) => {
    await lockPartnerRows(tx);
    const partner = await findPartner(tx, partnerId);
    const active = await findActiveWaitlistForPartner(tx, partnerId, now);
    const species = speciesRaw ? canonicalSpecies(speciesRaw, []) : undefined;
    const entry = species ? active.find((row) => row.species === species) : active[0];
    if (!entry) return null;
    await cancelMatchedRequestInTx(tx, entry, now, {
      notifyPelelang: true,
      partnerName: partner?.name,
    });
    await updatePartnerWaitlist(
      tx,
      entry.id,
      { status: "cancelled", matchedRequestId: null, notBefore: null },
      now,
    );
    await logEvent(tx, "partner_waitlist.cancelled", entry.id, { species: entry.species }, ctx);
    return { ...entry, status: "cancelled" as const, matchedRequestId: null };
  });
  if (!result) {
    return {
      waitlist: null,
      matched: false,
      message: "Siap Pak/Bu, tidak ada antrean aktif yang perlu dibatalkan.",
    };
  }
  await matchPartnerWaitlist(now, {}, ctx);
  return {
    waitlist: result,
    matched: false,
    message:
      `Baik Pak/Bu, antrean ${waitlistFish(result)} ${formatKg(result.remainingKg)} ` +
      "sudah saya batalkan. Kalau nanti butuh lagi, kabari saya saja ya.",
  };
}

/** Mitra menolak tawaran hasil antrean: antrean ditutup, stok lanjut ke berikutnya. */
export async function rejectWaitlistOffer(
  partnerId: string,
  now: Date = new Date(),
  ctx?: AuditContext,
): Promise<WaitlistResult> {
  const result = await getDb().transaction(async (tx) => {
    await lockPartnerRows(tx);
    const partner = await findPartner(tx, partnerId);
    const entry = (await findActiveWaitlistForPartner(tx, partnerId, now)).find(
      (row) => row.status === "matched",
    );
    if (!entry) return null;
    await cancelMatchedRequestInTx(tx, entry, now, {
      notifyPelelang: true,
      partnerName: partner?.name,
    });
    await updatePartnerWaitlist(
      tx,
      entry.id,
      { status: "cancelled", matchedRequestId: null, notBefore: null },
      now,
    );
    await logEvent(tx, "partner_waitlist.rejected_offer", entry.id, {}, ctx);
    return { ...entry, status: "cancelled" as const, matchedRequestId: null };
  });
  if (!result) {
    return {
      waitlist: null,
      matched: false,
      message: "Siap Pak/Bu, tidak ada tawaran antrean yang sedang menunggu jawaban.",
    };
  }
  await matchPartnerWaitlist(now, {}, ctx);
  return {
    waitlist: result,
    matched: false,
    message:
      `Baik Pak/Bu, tawaran ${waitlistFish(result)} tadi saya tutup dan antreannya saya akhiri. ` +
      "Semoga tangkapan berikutnya lebih cocok ya.",
  };
}

export interface MatchWaitlistOptions {
  excludeWaitlistIds?: string[];
}

/**
 * Pencocokan antrean deterministik. Dipanggil saat stok berubah dan oleh
 * scheduler sebagai jaring pengaman, bukan oleh LLM berkala. Urutan waktu
 * meminta, satu transaksi per tahanan, stok yang sama tidak dobel.
 */
export async function matchPartnerWaitlist(
  now: Date = new Date(),
  opts: MatchWaitlistOptions = {},
  ctx?: AuditContext,
): Promise<string[]> {
  const matchedRequestIds: string[] = [];
  const excluded = new Set(opts.excludeWaitlistIds ?? []);
  for (let round = 0; round < 50; round++) {
    const matchedId = await getDb().transaction(async (tx) => {
      await lockPartnerRows(tx);
      const waiting = await findWaitingWaitlist(tx, now);
      for (const candidate of waiting) {
        if (excluded.has(candidate.id)) continue;
        if (candidate.notBefore && candidate.notBefore > now) continue;
        const entry = await findPartnerWaitlistForUpdate(tx, candidate.id);
        if (!entry || entry.status !== "waiting" || entry.expiresAt <= now) continue;
        const availability = await loadAvailability(tx, entry.partnerId, now);
        const grades: Grade[] = entry.grade ? [entry.grade as Grade] : ["A", "B"];
        const options = grades.map((grade) => ({
          grade,
          lines: selectLines(
            availability,
            entry.species,
            grade,
            entry.remainingKg,
            entry.proposedPricePerKg ?? undefined,
            now,
            entry.maxPricePerKg ?? undefined,
          ),
        }));
        options.sort((a, b) => summarizeLines(b.lines).kg - summarizeLines(a.lines).kg);
        const chosen = options[0];
        if (!chosen) continue;
        const summary = summarizeLines(chosen.lines);
        if (summary.kg <= EPSILON) continue;
        const signature = stockSignature(
          chosen.lines.map((line) => ({
            batchId: line.batch.id,
            kg: line.kg,
            pricePerKg: line.pricePerKg,
          })),
        );
        // Stok yang sama persis tidak ditawarkan berulang ke mitra yang sama
        // sesudah diam, ditolak pelelang, atau tahanannya kedaluwarsa.
        if (entry.lastStockSignature === signature) continue;
        for (const line of chosen.lines) await lockBatchRow(tx, line.batch.id);
        const full = summary.kg + EPSILON >= entry.remainingKg;
        const belowFloor =
          entry.proposedPricePerKg !== null &&
          chosen.lines.some((line) => entry.proposedPricePerKg! < line.floor);
        const offerExpiresAt = new Date(now.getTime() + WAITLIST_OFFER_MINUTES * 60_000);
        const request: PartnerRequestRecord = {
          id: newId(),
          partnerId: entry.partnerId,
          species: entry.species,
          grade: chosen.grade,
          requestedKg: entry.remainingKg,
          fulfilledKg: summary.kg,
          pricePerKg: summary.pricePerKg,
          subtotal: summary.subtotal,
          proposedPricePerKg: entry.proposedPricePerKg,
          belowFloor,
          status: full ? "hold" : "quoted",
          source: full ? "waitlist_full" : "waitlist_partial",
          waitlistId: entry.id,
          quoteExpiresAt: offerExpiresAt,
          holdExpiresAt: full ? offerExpiresAt : null,
          decidedAt: null,
          createdAt: now,
          updatedAt: now,
        };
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
        await updatePartnerWaitlist(
          tx,
          entry.id,
          {
            status: "matched",
            matchedRequestId: request.id,
            lastStockSignature: signature,
            notBefore: null,
          },
          now,
        );
        const partner = availability.partner;
        if (full) {
          await enqueueHoldDecision(tx, request, partner, now, {
            fromWaitlist: true,
            mitraMessage:
              `Kabar baik Pak/Bu, ${entry.species} grade ${chosen.grade} yang Bapak/Ibu tunggu sudah ada. ` +
              `${formatKg(summary.kg)} bisa saya penuhi di ${formatRupiah(summary.pricePerKg)}/kg, ` +
              `subtotalnya *${formatRupiah(summary.subtotal)}*. Jatahnya saya tahan ${REQUEST_HOLD_MINUTES} menit ` +
              "sambil meminta keputusan pelelang, nanti saya kabari begitu ada jawaban ya. " +
              "Kalau tidak jadi, balas *TOLAK ANTREAN* ya.",
          });
        } else {
          const remainingAfter = Math.max(0, entry.remainingKg - summary.kg);
          await enqueueNotification(tx, {
            partnerId: entry.partnerId,
            text:
              `Kabar baik Pak/Bu, ${entry.species} grade ${chosen.grade} yang Bapak/Ibu tunggu sudah ada, ` +
              `baru bisa saya penuhi ${formatKg(summary.kg)} dari ${formatKg(entry.remainingKg)} ` +
              `di ${formatRupiah(summary.pricePerKg)}/kg, subtotalnya *${formatRupiah(summary.subtotal)}*. ` +
              `Jatah sebagian ini saya tahan ${WAITLIST_OFFER_MINUTES} menit. ` +
              `Balas *AMBIL* kalau mau ambil sebagian ini, sisa ${formatKg(remainingAfter)} tetap saya carikan. ` +
              "Kalau tidak jadi, balas *TOLAK ANTREAN* ya.",
            dedupeKey: `waitlist-partial-mitra:${request.id}`,
          });
        }
        await logEvent(
          tx,
          full ? "partner_waitlist.matched_full" : "partner_waitlist.matched_partial",
          entry.id,
          { requestId: request.id, kg: summary.kg, pricePerKg: summary.pricePerKg },
          ctx,
        );
        return request.id;
      }
      return null;
    });
    if (!matchedId) break;
    matchedRequestIds.push(matchedId);
  }
  return matchedRequestIds;
}

/** Antrean lewat hari operasional ditutup, tahanan terkait dilepas. */
export async function expirePartnerWaitlist(now: Date = new Date()): Promise<string[]> {
  const stale = await findExpiredWaitlist(getDb(), now);
  const expired: string[] = [];
  for (const candidate of stale) {
    const didExpire = await getDb().transaction(async (tx) => {
      await lockPartnerRows(tx);
      const entry = await findPartnerWaitlistForUpdate(tx, candidate.id);
      if (!entry || (entry.status !== "waiting" && entry.status !== "matched")) return false;
      if (entry.expiresAt > now) return false;
      const partner = await findPartner(tx, entry.partnerId);
      await cancelMatchedRequestInTx(tx, entry, now, {
        notifyPelelang: true,
        partnerName: partner?.name,
      });
      await updatePartnerWaitlist(
        tx,
        entry.id,
        { status: "expired", matchedRequestId: null, notBefore: null },
        now,
      );
      await enqueueNotification(tx, {
        partnerId: entry.partnerId,
        text:
          `Maaf Pak/Bu, antrean ${waitlistFish(entry)} ${formatKg(entry.remainingKg)} ` +
          "untuk hari ini sudah berakhir dan belum dapat jatah. " +
          "Kalau besok masih butuh, kabari saya lagi ya, saya catat antrean barunya.",
        dedupeKey: `waitlist-expired-mitra:${entry.id}`,
      });
      await logEvent(
        tx,
        "partner_waitlist.expired",
        entry.id,
        {},
        {
          actorRole: "system",
          actorId: "scheduler",
        },
      );
      return true;
    });
    if (didExpire) expired.push(candidate.id);
  }
  if (expired.length > 0) await matchPartnerWaitlist(now);
  return expired;
}

export async function getPartnerWaitlist(id: string): Promise<PartnerWaitlistRecord | null> {
  return findPartnerWaitlist(getDb(), id);
}

export async function getPartnerRequest(id: string): Promise<PartnerRequestRecord | null> {
  return findPartnerRequest(getDb(), id);
}
