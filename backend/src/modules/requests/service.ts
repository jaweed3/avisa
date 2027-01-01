import { getDb } from "../../db/client";
import {
  insertAllocation,
  insertAllocationLines,
  sumCommittedKgByBatch,
} from "../../db/repo/allocations";
import { findBatchesLandedBetween, lockBatchRow } from "../../db/repo/batches";
import { findDeals } from "../../db/repo/deals";
import { findDemands } from "../../db/repo/demands";
import { logEvent } from "../../db/repo/events";
import type { BatchRecord } from "../../db/repo/mappers";
import { insertOffers, setOfferStatus } from "../../db/repo/offers";
import { findPartner, lockPartnerRows } from "../../db/repo/partners";
import {
  findActivePartnerRequest,
  findActiveWaitlistForPartner,
  findActiveWaitlistForPartnerSpecies,
  findExpiredHeldRequests,
  findExpiredWaitlist,
  findExpiredWaitlistPartialOffers,
  findPartnerRequest,
  findPartnerRequestForUpdate,
  findPartnerWaitlist,
  findPartnerWaitlistForUpdate,
  findQuotedRequestsAfter,
  findRequestLines,
  findWaitingWaitlist,
  insertPartnerRequest,
  insertPartnerWaitlist,
  replaceRequestLines,
  updatePartnerRequest,
  updatePartnerWaitlist,
  type PartnerRequestRecord,
  type PartnerWaitlistRecord,
} from "../../db/repo/requests";
import {
  cancelRequestDecidePendings,
  findPelelangUserId,
  upsertRequestDecidePending,
} from "../../db/repo/wa";
import type { Executor } from "../../db/types";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import type { AuditContext } from "../../shared/agent";
import { ConflictError, NotFoundError } from "../../shared/errors";
import { newId } from "../../shared/id";
import type { Grade, Partner } from "../../shared/schemas";
import { negoFloor } from "../allocation/allocate";
import { byUrgency, remainingMinutes } from "../allocation/freshness";
import { reserveStock } from "../deals/service";
import { demandWindowFor, offerPriceFor } from "../demand/demand";
import { enqueueNotification } from "../notifications/service";
import { formatKg, formatRupiah } from "../offers/messages";
import { jakartaDayRange, usedPartnerCapacity } from "../partners/capacity";

export const REQUEST_QUOTE_MINUTES = 15;
export const REQUEST_HOLD_MINUTES = 15;
export const WAITLIST_OFFER_MINUTES = 15;
const EPSILON = 1e-9;

export interface PartnerRequestQuoteInput {
  species: string;
  kg: number;
  grade?: Grade;
  proposedPricePerKg?: number;
}

export interface RequestAlternative {
  species: string;
  grade: Grade;
  kg: number;
  pricePerKg: number;
  subtotal: number;
}

export interface PartnerRequestQuote {
  request: PartnerRequestRecord;
  alternatives: RequestAlternative[];
  capacityFreeKg: number;
  message: string;
}

interface QuoteLine {
  batch: BatchRecord;
  kg: number;
  pricePerKg: number;
  floor: number;
}

interface Availability {
  partner: Partner;
  capacityFreeKg: number;
  batches: BatchRecord[];
  committed: Map<string, number>;
  demands: Awaited<ReturnType<typeof findDemands>>;
  usedKg: number;
}

const SPECIES_ALIASES: Record<string, string> = {
  tongol: "tongkol",
  tongkoll: "tongkol",
  cakalng: "cakalang",
  kakapp: "kakap",
  bandng: "bandeng",
  lemuruu: "lemuru",
  kembng: "kembung",
};

function normalizeSpecies(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z\s-]/g, "")
    .replace(/\s+/g, " ");
  return SPECIES_ALIASES[cleaned] ?? cleaned;
}

function editDistance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) rows[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      rows[i]![j] = Math.min(
        rows[i - 1]![j]! + 1,
        rows[i]![j - 1]! + 1,
        rows[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return rows[a.length]![b.length]!;
}

function canonicalSpecies(raw: string, batches: BatchRecord[]): string {
  const normalized = normalizeSpecies(raw);
  const known = [...new Set(batches.map((batch) => normalizeSpecies(batch.species)))];
  if (known.includes(normalized)) return normalized;
  const close = known
    .map((species) => ({ species, distance: editDistance(normalized, species) }))
    .filter((item) => item.distance <= 2)
    .sort((a, b) => a.distance - b.distance)[0];
  return close?.species ?? normalized;
}

async function loadAvailability(
  exec: Executor,
  partnerId: string,
  now: Date,
): Promise<Availability> {
  const partner = await findPartner(exec, partnerId);
  if (!partner) throw new NotFoundError("Mitra tidak ditemukan.", "PARTNER_NOT_FOUND");
  const { start, end } = jakartaDayRange(now);
  const [batches, demands, used] = await Promise.all([
    findBatchesLandedBetween(exec, start, end),
    findDemands(exec, { partnerId }),
    usedPartnerCapacity(exec, { now }),
  ]);
  const committed = await sumCommittedKgByBatch(
    exec,
    batches.map((batch) => batch.id),
  );
  const usedKg = used.get(partnerId) ?? 0;
  return {
    partner,
    capacityFreeKg: Math.max(0, partner.capacityKg - usedKg),
    batches,
    committed,
    demands,
    usedKg,
  };
}

function demandCapKg(availability: Availability, species: string, grade: Grade): number {
  const matching = availability.demands.filter(
    (demand) =>
      demand.active &&
      demand.grade === grade &&
      (demand.species === null || normalizeSpecies(demand.species) === species),
  );
  if (matching.length === 0) return availability.capacityFreeKg;
  const kgPerDay = matching.reduce((sum, demand) => sum + demand.kgPerDay, 0);
  return Math.max(0, Math.min(availability.capacityFreeKg, kgPerDay - availability.usedKg));
}

function eligibleBatches(
  availability: Availability,
  species: string,
  grade: Grade,
  now: Date,
): BatchRecord[] {
  return byUrgency(
    availability.batches.filter(
      (batch) =>
        normalizeSpecies(batch.species) === species &&
        batch.grade === grade &&
        batch.status !== "expired" &&
        batch.status !== "draft" &&
        remainingMinutes(batch, now) > 0 &&
        availability.partner.grades.includes(batch.grade) &&
        (batch.boundPartnerId === null || batch.boundPartnerId === availability.partner.id),
    ),
    now,
  );
}

function selectLines(
  availability: Availability,
  species: string,
  grade: Grade,
  wantedKg: number,
  proposedPricePerKg: number | undefined,
  now: Date,
  maxPricePerKg?: number,
): QuoteLine[] {
  const capKg = Math.min(wantedKg, demandCapKg(availability, species, grade));
  if (capKg <= EPSILON) return [];
  const lines: QuoteLine[] = [];
  let remaining = capKg;
  for (const batch of eligibleBatches(availability, species, grade, now)) {
    if (remaining <= EPSILON) break;
    const freeKg = Math.max(0, batch.kg - (availability.committed.get(batch.id) ?? 0));
    if (freeKg <= EPSILON) continue;
    const window = demandWindowFor(
      availability.partner,
      {
        id: batch.id,
        species: batch.species,
        kg: batch.kg,
        grade: batch.grade,
        askPricePerKg: batch.askPricePerKg,
      },
      availability.demands,
    );
    const ceiling =
      window.ceilingPricePerKg > 0 ? window.ceilingPricePerKg : availability.partner.basePrice;
    const quotePrice = offerPriceFor(availability.partner, {
      id: batch.id,
      species: batch.species,
      kg: batch.kg,
      grade: batch.grade,
      askPricePerKg: batch.askPricePerKg,
    });
    // Harga di atas plafon mitra tidak ditawarkan diam-diam. Usulan mitra yang
    // lebih rendah tetap dicatat untuk diputuskan pelelang.
    if (proposedPricePerKg === undefined && quotePrice > ceiling) continue;
    if (maxPricePerKg !== undefined && (proposedPricePerKg ?? quotePrice) > maxPricePerKg) continue;
    const kg = Math.min(remaining, freeKg);
    lines.push({
      batch,
      kg,
      pricePerKg: proposedPricePerKg ?? quotePrice,
      floor: negoFloor(quotePrice, availability.partner.tengkulakPrice),
    });
    remaining -= kg;
  }
  return lines;
}

function summarizeLines(lines: QuoteLine[]): { kg: number; pricePerKg: number; subtotal: number } {
  const kg = lines.reduce((sum, line) => sum + line.kg, 0);
  const subtotal = Math.round(lines.reduce((sum, line) => sum + line.kg * line.pricePerKg, 0));
  return { kg, pricePerKg: kg > 0 ? Math.round(subtotal / kg) : 0, subtotal };
}

function alternativesFor(
  availability: Availability,
  species: string,
  grade: Grade,
  wantedKg: number,
  now: Date,
): RequestAlternative[] {
  const groups = new Map<string, { species: string; grade: Grade }>();
  for (const batch of availability.batches) {
    const batchSpecies = normalizeSpecies(batch.species);
    if (batchSpecies === species && batch.grade === grade) continue;
    groups.set(`${batchSpecies}:${batch.grade}`, { species: batchSpecies, grade: batch.grade });
  }
  const alternatives: RequestAlternative[] = [];
  for (const group of groups.values()) {
    const lines = selectLines(availability, group.species, group.grade, wantedKg, undefined, now);
    const summary = summarizeLines(lines);
    if (summary.kg > EPSILON) alternatives.push({ ...group, ...summary });
  }
  return alternatives.sort((a, b) => b.kg - a.kg).slice(0, 2);
}

function quoteMessage(input: {
  species: string;
  grade: Grade;
  requestedKg: number;
  fulfilledKg: number;
  pricePerKg: number;
  subtotal: number;
  proposedPricePerKg?: number;
  capacityFreeKg: number;
  alternatives: RequestAlternative[];
}): string {
  const fish = `${input.species} grade ${input.grade}`;
  if (input.fulfilledKg <= EPSILON) {
    const alt = input.alternatives[0];
    const altText = alt
      ? ` Yang bisa saya carikan sekarang ${alt.species} grade ${alt.grade} ${formatKg(alt.kg)} di ${formatRupiah(alt.pricePerKg)}/kg.`
      : "";
    const capacityText =
      input.capacityFreeKg <= EPSILON ? " Kapasitas Bapak/Ibu hari ini juga sudah penuh." : "";
    return (
      `Maaf Pak/Bu, ${fish} yang bisa saya tawarkan ke Bapak/Ibu saat ini sedang kosong.` +
      `${capacityText}${altText}\n\nKalau mau saya carikan begitu ada lagi, balas *ANTRI* ya. ` +
      "Saya catat antreannya untuk hari ini dan kabari Bapak/Ibu begitu ada yang cocok."
    );
  }
  const partial =
    input.fulfilledKg + EPSILON < input.requestedKg
      ? ` Dari ${formatKg(input.requestedKg)} yang Bapak/Ibu minta, yang bisa saya penuhi sekarang ${formatKg(input.fulfilledKg)}.`
      : ` ${formatKg(input.fulfilledKg)} bisa saya penuhi untuk Bapak/Ibu.`;
  const priceText =
    input.proposedPricePerKg !== undefined
      ? `Usulan ${formatRupiah(input.proposedPricePerKg)}/kg saya catat, subtotalnya *${formatRupiah(input.subtotal)}*. Harga itu belum saya setujui sendiri, nanti saya tanyakan dulu ke pelelangnya.`
      : `Harganya ${formatRupiah(input.pricePerKg)}/kg, subtotalnya *${formatRupiah(input.subtotal)}*.`;
  const alt = input.fulfilledKg + EPSILON < input.requestedKg ? input.alternatives[0] : undefined;
  const altText = alt
    ? ` Alternatifnya ada ${alt.species} grade ${alt.grade} ${formatKg(alt.kg)} di ${formatRupiah(alt.pricePerKg)}/kg.`
    : "";
  const queueText =
    input.fulfilledKg + EPSILON < input.requestedKg
      ? ` Kalau mau sisanya saya carikan juga, balas *ANTRI* ya, nanti saya kabari begitu ada lagi.`
      : "";
  return (
    `Ada Pak/Bu, ${fish}.${partial} ${priceText}${altText}\n\n` +
    `Kalau cocok, balas *AMBIL* ya. Saya tahan jatahnya ${REQUEST_HOLD_MINUTES} menit ` +
    `sambil meminta keputusan pelelang. Penawaran ini berlaku 15 menit.${queueText}`
  );
}

export async function quotePartnerRequest(
  partnerId: string,
  input: PartnerRequestQuoteInput,
  now: Date = new Date(),
  ctx?: AuditContext,
): Promise<PartnerRequestQuote> {
  // Antrean lama yang cocok didahulukan: stok yang baru bebas ditahan untuk
  // mereka sebelum permintaan langsung baru dihitung, supaya tidak menyerobot.
  await matchPartnerWaitlist(now, {}, ctx);
  const availability = await loadAvailability(getDb(), partnerId, now);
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
  const ownMatched = (await findActiveWaitlistForPartner(getDb(), partnerId, now)).find(
    (entry) => entry.species === species && entry.status === "matched" && entry.matchedRequestId,
  );
  if (ownMatched?.matchedRequestId) {
    const matchedRequest = await findPartnerRequest(getDb(), ownMatched.matchedRequestId);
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

  const existing = (await findQuotedRequestsAfter(getDb(), partnerId, now)).find(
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
  if (existing)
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
  await getDb().transaction(async (tx) => {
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
  });
  return { request, alternatives, capacityFreeKg: availability.capacityFreeKg, message };
}

async function outstandingReceivable(exec: Executor, partnerId: string): Promise<number> {
  const deals = await findDeals(exec, partnerId);
  return deals
    .filter((deal) => deal.status === "locked" || deal.status === "settled")
    .reduce((sum, deal) => sum + Math.max(0, deal.receivable - deal.paidAmount), 0);
}

export interface HoldPartnerRequestResult {
  status: "hold" | "already_hold" | "insufficient" | "none";
  request: PartnerRequestRecord | null;
  message: string;
}

/** Pending keputusan pelelang + kabar mitra untuk satu tahanan permintaan. */
async function enqueueHoldDecision(
  tx: Executor,
  held: PartnerRequestRecord,
  partner: Partner,
  now: Date,
  opts: { fromWaitlist?: boolean; mitraMessage?: string } = {},
): Promise<string> {
  const holdExpiresAt =
    held.holdExpiresAt ?? new Date(now.getTime() + REQUEST_HOLD_MINUTES * 60_000);
  const receivable = await outstandingReceivable(tx, held.partnerId);
  const summaryText =
    `Permintaan ${partner.name}: ${held.species} grade ${held.grade} ${formatKg(held.fulfilledKg)} ` +
    `di ${formatRupiah(held.pricePerKg)}/kg, subtotal ${formatRupiah(held.subtotal)}`;
  await upsertRequestDecidePending(tx, {
    actorId: (await findPelelangUserId(tx)) ?? "wa-pelelang",
    requestId: held.id,
    partnerId: held.partnerId,
    partnerName: partner.name,
    species: held.species,
    grade: held.grade,
    kg: held.fulfilledKg,
    pricePerKg: held.pricePerKg,
    subtotal: held.subtotal,
    summary: summaryText,
    expiresAt: holdExpiresAt,
    now,
  });
  const floorText = held.belowFloor
    ? ` Harga usulan ini di bawah kisaran yang biasa saya setujui sendiri, jadi belum saya jawab setuju.`
    : "";
  const receivableText =
    receivable > 0 ? ` Piutang mitra saat ini ${formatRupiah(receivable)}.` : "";
  const waitlistText = opts.fromWaitlist ? " Ini dari antrean tunggu mitra." : "";
  await enqueueNotification(tx, {
    partnerId: PELELANG_ID,
    text:
      `Untuk Bapak/Ibu pelelang: ${partner.name} meminta ${held.species} grade ${held.grade} ` +
      `${formatKg(held.fulfilledKg)} di ${formatRupiah(held.pricePerKg)}/kg, ` +
      `subtotalnya *${formatRupiah(held.subtotal)}*.${waitlistText}${floorText}${receivableText} ` +
      `Jatahnya saya tahan ${REQUEST_HOLD_MINUTES} menit. Balas YA kalau Bapak/Ibu setujui, atau TIDAK kalau belum bisa ya.`,
    dedupeKey: `request-decide:${held.id}`,
  });
  const mitraMessage =
    opts.mitraMessage ??
    `Siap Pak/Bu, ${held.species} grade ${held.grade} ${formatKg(held.fulfilledKg)} ` +
      `di ${formatRupiah(held.pricePerKg)}/kg sudah saya tahan ${REQUEST_HOLD_MINUTES} menit, ` +
      `subtotalnya *${formatRupiah(held.subtotal)}*. Saya tanyakan dulu ke pelelangnya ya, ` +
      "nanti saya kabari begitu ada keputusan.";
  await enqueueNotification(tx, {
    partnerId: held.partnerId,
    text: mitraMessage,
    dedupeKey: `request-hold-mitra:${held.id}`,
  });
  return mitraMessage;
}

function stockSignature(lines: Array<{ batchId: string; kg: number }>): string {
  return lines
    .map((line) => `${line.batchId}:${line.kg}`)
    .sort()
    .join("|");
}

/** Balasan AMBIL mitra: tahan stok dan kirim satu keputusan ke pelelang. */
export async function holdActivePartnerRequest(
  partnerId: string,
  now: Date = new Date(),
  ctx?: AuditContext,
): Promise<HoldPartnerRequestResult> {
  return getDb().transaction(async (tx) => {
    await lockPartnerRows(tx);
    const active = await findActivePartnerRequest(tx, partnerId, now);
    if (!active || active.fulfilledKg <= EPSILON) {
      return {
        status: "none" as const,
        request: null,
        message:
          "Maaf Pak/Bu, belum ada penawaran permintaan yang aktif untuk ditahan. " +
          "Sebutkan ikan dan kilonya ya, nanti saya carikan dulu.",
      };
    }
    const request = await findPartnerRequestForUpdate(tx, active.id);
    if (!request) throw new NotFoundError("Permintaan tidak ditemukan.", "REQUEST_NOT_FOUND");
    if (request.status === "hold") {
      return {
        status: "already_hold" as const,
        request,
        message:
          `Siap Pak/Bu, ${request.species} grade ${request.grade} ${formatKg(request.fulfilledKg)} ` +
          "sudah saya tahan dan sedang menunggu keputusan pelelang. Nanti saya kabari begitu ada jawaban ya.",
      };
    }
    if (request.quoteExpiresAt <= now) {
      await updatePartnerRequest(tx, request.id, { status: "expired", decidedAt: now }, now);
      return {
        status: "none" as const,
        request,
        message:
          "Maaf Pak/Bu, penawaran tadi sudah lewat waktunya. Sebutkan lagi ikan dan kilonya ya, saya cekkan yang terbaru.",
      };
    }

    // Tawaran sebagian dari antrean sudah menahan stoknya. AMBIL mitra
    // mengubahnya jadi tahanan menunggu keputusan pelelang, sisa antrean
    // tetap tercatat sampai deal sebagian ini diputuskan.
    if (request.source === "waitlist_partial") {
      const partner = await findPartner(tx, partnerId);
      if (!partner) throw new NotFoundError("Mitra tidak ditemukan.", "PARTNER_NOT_FOUND");
      const holdExpiresAt = new Date(now.getTime() + REQUEST_HOLD_MINUTES * 60_000);
      await updatePartnerRequest(tx, request.id, { status: "hold", holdExpiresAt }, now);
      const held: PartnerRequestRecord = {
        ...request,
        status: "hold",
        holdExpiresAt,
        updatedAt: now,
      };
      const mitraMessage = await enqueueHoldDecision(tx, held, partner, now, {
        fromWaitlist: true,
      });
      await logEvent(tx, "partner_request.hold", held.id, held, ctx);
      return { status: "hold" as const, request: held, message: mitraMessage };
    }

    const availability = await loadAvailability(tx, partnerId, now);
    const lines = selectLines(
      availability,
      request.species,
      request.grade as Grade,
      request.fulfilledKg,
      request.proposedPricePerKg ?? undefined,
      now,
    );
    const summary = summarizeLines(lines);
    if (summary.kg + EPSILON < request.fulfilledKg) {
      return {
        status: "insufficient" as const,
        request,
        message:
          `Maaf Pak/Bu, jatah ${request.species} grade ${request.grade} yang masih bisa saya tahan ` +
          `sekarang tinggal ${formatKg(summary.kg)}, jadi belum saya kunci supaya tidak dobel. ` +
          "Kalau mau jumlah itu, sebutkan lagi ya, saya buatkan penawaran barunya.",
      };
    }
    for (const line of lines) await lockBatchRow(tx, line.batch.id);
    const belowFloor =
      request.proposedPricePerKg !== null &&
      lines.some((line) => request.proposedPricePerKg! < line.floor);
    const holdExpiresAt = new Date(now.getTime() + REQUEST_HOLD_MINUTES * 60_000);
    await replaceRequestLines(
      tx,
      request.id,
      lines.map((line) => ({
        id: newId(),
        batchId: line.batch.id,
        kg: line.kg,
        pricePerKg: line.pricePerKg,
      })),
    );
    await updatePartnerRequest(
      tx,
      request.id,
      {
        status: "hold",
        fulfilledKg: summary.kg,
        pricePerKg: summary.pricePerKg,
        subtotal: summary.subtotal,
        belowFloor,
        holdExpiresAt,
      },
      now,
    );
    const held: PartnerRequestRecord = {
      ...request,
      status: "hold",
      fulfilledKg: summary.kg,
      pricePerKg: summary.pricePerKg,
      subtotal: summary.subtotal,
      belowFloor,
      holdExpiresAt,
      updatedAt: now,
    };
    const mitraMessage = await enqueueHoldDecision(tx, held, availability.partner, now);
    await logEvent(tx, "partner_request.hold", held.id, held, ctx);
    return { status: "hold" as const, request: held, message: mitraMessage };
  });
}

export interface DecidePartnerRequestResult {
  status: "approved" | "rejected";
  request: PartnerRequestRecord;
  subtotal: number;
  dealCount: number;
}

/** Keputusan pelelang atas tahanan permintaan mitra. */
export async function decidePartnerRequest(
  requestId: string,
  decision: "accept" | "reject",
  now: Date = new Date(),
  ctx?: AuditContext,
): Promise<DecidePartnerRequestResult> {
  const result = await decidePartnerRequestInTx(requestId, decision, now, ctx);
  if (decision === "reject") {
    // Stok yang dilepas langsung dicarikan ke antrean berikutnya. Antrean
    // yang baru ditolak pelelang tidak ditawari stok yang sama persis lagi
    // lewat tanda stoknya, jadi tidak perlu pengecualian khusus di sini.
    await matchPartnerWaitlist(now, {}, ctx);
  }
  return result;
}

async function decidePartnerRequestInTx(
  requestId: string,
  decision: "accept" | "reject",
  now: Date,
  ctx?: AuditContext,
): Promise<DecidePartnerRequestResult> {
  return getDb().transaction(async (tx) => {
    await lockPartnerRows(tx);
    const request = await findPartnerRequestForUpdate(tx, requestId);
    if (!request) throw new NotFoundError("Permintaan tidak ditemukan.", "REQUEST_NOT_FOUND");
    if (request.status !== "hold" || !request.holdExpiresAt || request.holdExpiresAt <= now) {
      throw new ConflictError(
        "Permintaan itu sudah tidak menunggu keputusan lagi.",
        "INVALID_STATE_TRANSITION",
      );
    }
    const partner = await findPartner(tx, request.partnerId);
    const partnerName = partner?.name ?? request.partnerId;
    if (decision === "reject") {
      await updatePartnerRequest(tx, request.id, { status: "rejected", decidedAt: now }, now);
      await cancelRequestDecidePendings(tx, request.id, now);
      if (request.waitlistId) {
        const entry = await findPartnerWaitlistForUpdate(tx, request.waitlistId);
        if (entry && entry.status === "matched") {
          await updatePartnerWaitlist(
            tx,
            entry.id,
            { status: "waiting" as const, matchedRequestId: null },
            now,
          );
        }
      }
      await enqueueNotification(tx, {
        partnerId: request.partnerId,
        text:
          `Maaf Pak/Bu, permintaan ${request.species} grade ${request.grade} ` +
          `${formatKg(request.fulfilledKg)} tadi belum bisa kami penuhi. ` +
          (request.waitlistId
            ? "Antrean Bapak/Ibu tetap saya catat, saya kabari lagi kalau ada tangkapan berikutnya yang cocok ya."
            : "Terima kasih sudah mengabari, semoga tangkapan berikutnya lebih cocok ya."),
        dedupeKey: `request-reject-mitra:${request.id}`,
      });
      await logEvent(tx, "partner_request.rejected", request.id, { partnerName }, ctx);
      return {
        status: "rejected" as const,
        request: { ...request, status: "rejected", decidedAt: now },
        subtotal: request.subtotal,
        dealCount: 0,
      };
    }

    const lines = await findRequestLines(tx, request.id);
    if (lines.length === 0) {
      throw new ConflictError("Permintaan tidak punya baris stok.", "INVALID_STATE_TRANSITION");
    }
    const committed = await sumCommittedKgByBatch(
      tx,
      lines.map((line) => line.batchId),
    );
    for (const line of lines) {
      await lockBatchRow(tx, line.batchId);
      const batch = availabilityBatch(
        await findBatchesLandedBetween(tx, jakartaDayRange(now).start, jakartaDayRange(now).end),
        line.batchId,
      );
      const otherCommitted = (committed.get(line.batchId) ?? 0) - line.kg;
      if (!batch || otherCommitted + line.kg > batch.kg + EPSILON) {
        throw new ConflictError("Stok permintaan sudah berubah.", "INSUFFICIENT_STOCK");
      }
    }
    const allocationId = newId();
    await insertAllocation(tx, { id: allocationId, status: "approved" });
    await insertAllocationLines(
      tx,
      lines.map((line) => ({
        id: newId(),
        allocationId,
        batchId: line.batchId,
        partnerId: request.partnerId,
        kg: line.kg,
        pricePerKg: line.pricePerKg,
        yesterdayPrice: partner?.yesterdayPrice ?? line.pricePerKg,
        tengkulakPrice: partner?.tengkulakPrice ?? 0,
        reason: `Permintaan mitra ${partnerName} lewat WhatsApp, disetujui pelelang.`,
      })),
    );
    let dealCount = 0;
    for (const line of lines) {
      const offer = {
        id: newId(),
        allocationId,
        batchId: line.batchId,
        partnerId: request.partnerId,
        kg: line.kg,
        pricePerKg: line.pricePerKg,
        negotiatedPricePerKg: line.pricePerKg,
        negotiatedKg: line.kg,
        redistributedOfferId: null,
        status: "negotiating" as const,
        deadlineAt: request.holdExpiresAt,
        createdAt: now,
      };
      await insertOffers(tx, [offer]);
      const deal = await reserveStock(tx, { offer, kg: line.kg, pricePerKg: line.pricePerKg });
      await setOfferStatus(tx, offer.id, "accepted");
      await logEvent(tx, "deal.locked", deal.id, deal, ctx);
      dealCount += 1;
    }
    await updatePartnerRequest(tx, request.id, { status: "approved", decidedAt: now }, now);
    await cancelRequestDecidePendings(tx, request.id, now);
    let waitlistRemainingKg = 0;
    if (request.waitlistId) {
      const entry = await findPartnerWaitlistForUpdate(tx, request.waitlistId);
      if (entry && entry.status === "matched") {
        waitlistRemainingKg = Math.max(0, entry.remainingKg - request.fulfilledKg);
        await updatePartnerWaitlist(
          tx,
          entry.id,
          {
            remainingKg: waitlistRemainingKg,
            status: waitlistRemainingKg <= EPSILON ? "fulfilled" : "waiting",
            matchedRequestId: null,
            lastStockSignature: waitlistRemainingKg <= EPSILON ? entry.lastStockSignature : null,
            notBefore: null,
          },
          now,
        );
      }
    }
    const opening = request.belowFloor
      ? "Alhamdulillah Pak/Bu, pelelangnya setuju sama harga yang Bapak/Ibu usulkan."
      : "Alhamdulillah Pak/Bu, pelelangnya setuju sama permintaannya.";
    await enqueueNotification(tx, {
      partnerId: request.partnerId,
      text:
        `${opening} Jadi ${request.species} grade ${request.grade} ${formatKg(request.fulfilledKg)} ` +
        `x *${formatRupiah(request.pricePerKg)}/kg*, subtotalnya *${formatRupiah(request.subtotal)}*. ` +
        "Sudah saya catat ya, nanti pelelang akan mengabari soal pengambilan dan pembayarannya." +
        (waitlistRemainingKg > EPSILON
          ? ` Sisa antrean ${formatKg(waitlistRemainingKg)} tetap saya carikan ya.`
          : ""),
      dedupeKey: `request-approved-mitra:${request.id}`,
    });
    await logEvent(tx, "partner_request.approved", request.id, { partnerName, dealCount }, ctx);
    return {
      status: "approved" as const,
      request: { ...request, status: "approved", decidedAt: now },
      subtotal: request.subtotal,
      dealCount,
    };
  });
}

function availabilityBatch(batches: BatchRecord[], batchId: string): BatchRecord | undefined {
  return batches.find((batch) => batch.id === batchId);
}

/**
 * Lepas tahanan yang lewat 15 menit tanpa keputusan pelelang dan tawaran
 * sebagian antrean yang tidak dijawab mitra. Stoknya langsung dicarikan ke
 * antrean berikutnya.
 */
export async function expirePartnerRequests(now: Date = new Date()): Promise<string[]> {
  const stale = [
    ...(await findExpiredHeldRequests(getDb(), now)),
    ...(await findExpiredWaitlistPartialOffers(getDb(), now)),
  ];
  const expired: string[] = [];
  for (const candidate of stale) {
    const didExpire = await getDb().transaction(async (tx) => {
      await lockPartnerRows(tx);
      const request = await findPartnerRequestForUpdate(tx, candidate.id);
      const partialOffer =
        request?.status === "quoted" &&
        request.source === "waitlist_partial" &&
        request.quoteExpiresAt <= now;
      const holdExpired =
        request?.status === "hold" &&
        request.holdExpiresAt !== null &&
        request.holdExpiresAt <= now;
      if (!request || (!partialOffer && !holdExpired)) return false;
      const partner = await findPartner(tx, request.partnerId);
      await updatePartnerRequest(tx, request.id, { status: "expired", decidedAt: now }, now);
      await cancelRequestDecidePendings(tx, request.id, now);
      if (request.waitlistId) {
        const entry = await findPartnerWaitlistForUpdate(tx, request.waitlistId);
        if (entry && entry.status === "matched") {
          await updatePartnerWaitlist(
            tx,
            entry.id,
            { status: "waiting" as const, matchedRequestId: null },
            now,
          );
        }
      }
      await enqueueNotification(tx, {
        partnerId: request.partnerId,
        text: partialOffer
          ? `Maaf Pak/Bu, tawaran sebagian ${request.species} grade ${request.grade} ` +
            `${formatKg(request.fulfilledKg)} tadi sudah lewat ${WAITLIST_OFFER_MINUTES} menit ` +
            "tanpa jawaban, jadi saya lepas dulu ya. Antrean Bapak/Ibu tetap saya carikan, " +
            "saya kabari lagi kalau ada stok berikutnya yang cocok."
          : `Maaf Pak/Bu, tahanan ${request.species} grade ${request.grade} ` +
            `${formatKg(request.fulfilledKg)} tadi sudah lewat ${REQUEST_HOLD_MINUTES} menit ` +
            "tanpa keputusan, jadi saya lepas dulu ya. " +
            (request.waitlistId
              ? "Antrean Bapak/Ibu tetap saya catat, saya kabari kalau ada tangkapan berikutnya yang cocok ya."
              : "Kalau masih butuh, sebutkan lagi saja, saya cekkan yang terbaru."),
        dedupeKey: `request-expired-mitra:${request.id}`,
      });
      if (!partialOffer) {
        await enqueueNotification(tx, {
          partnerId: PELELANG_ID,
          text:
            `Untuk Bapak/Ibu pelelang: permintaan ${partner?.name ?? request.partnerId} ` +
            `${request.species} grade ${request.grade} ${formatKg(request.fulfilledKg)} ` +
            `sudah lewat ${REQUEST_HOLD_MINUTES} menit tanpa keputusan, tahanannya saya lepas ya.`,
          dedupeKey: `request-expired-pelelang:${request.id}`,
        });
      }
      await logEvent(
        tx,
        "partner_request.expired",
        request.id,
        {},
        { actorRole: "system", actorId: "scheduler" },
      );
      return true;
    });
    if (didExpire) expired.push(candidate.id);
  }
  if (expired.length > 0) await matchPartnerWaitlist(now);
  return expired;
}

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
  return {
    waitlist: fresh,
    matched: isMatched,
    message: isMatched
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
  const quotes = await findQuotedRequestsAfter(
    getDb(),
    partnerId,
    new Date(now.getTime() - 60_000),
  );
  const quote = quotes.find((row) => row.source === "direct" && row.fulfilledKg < row.requestedKg);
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
    const species = speciesRaw ? normalizeSpecies(speciesRaw) : undefined;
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
          chosen.lines.map((line) => ({ batchId: line.batch.id, kg: line.kg })),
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
