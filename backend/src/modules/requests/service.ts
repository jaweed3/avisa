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
  findExpiredHeldRequests,
  findPartnerRequest,
  findPartnerRequestForUpdate,
  findQuotedRequestsAfter,
  findRequestLines,
  insertPartnerRequest,
  replaceRequestLines,
  updatePartnerRequest,
  type PartnerRequestRecord,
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
      `${capacityText}${altText} Kalau mau, kebutuhan Bapak/Ibu saya catat dulu ya, ` +
      "nanti pelelang bisa ikut mencarikan saat ada tangkapan berikutnya."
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
  return (
    `Ada Pak/Bu, ${fish}.${partial} ${priceText}${altText}\n\n` +
    `Kalau cocok, balas *AMBIL* ya. Saya tahan jatahnya ${REQUEST_HOLD_MINUTES} menit ` +
    "sambil meminta keputusan pelelang. Penawaran ini berlaku 15 menit."
  );
}

export async function quotePartnerRequest(
  partnerId: string,
  input: PartnerRequestQuoteInput,
  now: Date = new Date(),
  ctx?: AuditContext,
): Promise<PartnerRequestQuote> {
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
    const partner = availability.partner;
    const receivable = await outstandingReceivable(tx, partnerId);
    const summaryText =
      `Permintaan ${partner.name}: ${held.species} grade ${held.grade} ${formatKg(held.fulfilledKg)} ` +
      `di ${formatRupiah(held.pricePerKg)}/kg, subtotal ${formatRupiah(held.subtotal)}`;
    await upsertRequestDecidePending(tx, {
      actorId: (await findPelelangUserId(tx)) ?? "wa-pelelang",
      requestId: held.id,
      partnerId,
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
    const floorText = belowFloor
      ? ` Harga usulan ini di bawah kisaran yang biasa saya setujui sendiri, jadi belum saya jawab setuju.`
      : "";
    const receivableText =
      receivable > 0 ? ` Piutang mitra saat ini ${formatRupiah(receivable)}.` : "";
    await enqueueNotification(tx, {
      partnerId: PELELANG_ID,
      text:
        `Untuk Bapak/Ibu pelelang: ${partner.name} meminta ${held.species} grade ${held.grade} ` +
        `${formatKg(held.fulfilledKg)} di ${formatRupiah(held.pricePerKg)}/kg, ` +
        `subtotalnya *${formatRupiah(held.subtotal)}*.${floorText}${receivableText} ` +
        `Jatahnya saya tahan ${REQUEST_HOLD_MINUTES} menit. Balas YA kalau Bapak/Ibu setujui, atau TIDAK kalau belum bisa ya.`,
      dedupeKey: `request-decide:${held.id}`,
    });
    const mitraMessage =
      `Siap Pak/Bu, ${held.species} grade ${held.grade} ${formatKg(held.fulfilledKg)} ` +
      `di ${formatRupiah(held.pricePerKg)}/kg sudah saya tahan ${REQUEST_HOLD_MINUTES} menit, ` +
      `subtotalnya *${formatRupiah(held.subtotal)}*. Saya tanyakan dulu ke pelelangnya ya, ` +
      "nanti saya kabari begitu ada keputusan.";
    await enqueueNotification(tx, {
      partnerId,
      text: mitraMessage,
      dedupeKey: `request-hold-mitra:${held.id}`,
    });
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
      await enqueueNotification(tx, {
        partnerId: request.partnerId,
        text:
          `Maaf Pak/Bu, permintaan ${request.species} grade ${request.grade} ` +
          `${formatKg(request.fulfilledKg)} tadi belum bisa kami penuhi. ` +
          "Terima kasih sudah mengabari, semoga tangkapan berikutnya lebih cocok ya.",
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
    const opening = request.belowFloor
      ? "Alhamdulillah Pak/Bu, pelelangnya setuju sama harga yang Bapak/Ibu usulkan."
      : "Alhamdulillah Pak/Bu, pelelangnya setuju sama permintaannya.";
    await enqueueNotification(tx, {
      partnerId: request.partnerId,
      text:
        `${opening} Jadi ${request.species} grade ${request.grade} ${formatKg(request.fulfilledKg)} ` +
        `x *${formatRupiah(request.pricePerKg)}/kg*, subtotalnya *${formatRupiah(request.subtotal)}*. ` +
        "Sudah saya catat ya, nanti pelelang akan mengabari soal pengambilan dan pembayarannya.",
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

/** Lepas tahanan yang lewat 15 menit tanpa keputusan pelelang. */
export async function expirePartnerRequests(now: Date = new Date()): Promise<string[]> {
  const stale = await findExpiredHeldRequests(getDb(), now);
  const expired: string[] = [];
  for (const candidate of stale) {
    const didExpire = await getDb().transaction(async (tx) => {
      const request = await findPartnerRequestForUpdate(tx, candidate.id);
      if (
        !request ||
        request.status !== "hold" ||
        !request.holdExpiresAt ||
        request.holdExpiresAt > now
      ) {
        return false;
      }
      const partner = await findPartner(tx, request.partnerId);
      await updatePartnerRequest(tx, request.id, { status: "expired", decidedAt: now }, now);
      await cancelRequestDecidePendings(tx, request.id, now);
      await enqueueNotification(tx, {
        partnerId: request.partnerId,
        text:
          `Maaf Pak/Bu, tahanan ${request.species} grade ${request.grade} ` +
          `${formatKg(request.fulfilledKg)} tadi sudah lewat ${REQUEST_HOLD_MINUTES} menit ` +
          "tanpa keputusan, jadi saya lepas dulu ya. Kalau masih butuh, sebutkan lagi saja, saya cekkan yang terbaru.",
        dedupeKey: `request-expired-mitra:${request.id}`,
      });
      await enqueueNotification(tx, {
        partnerId: PELELANG_ID,
        text:
          `Untuk Bapak/Ibu pelelang: permintaan ${partner?.name ?? request.partnerId} ` +
          `${request.species} grade ${request.grade} ${formatKg(request.fulfilledKg)} ` +
          `sudah lewat ${REQUEST_HOLD_MINUTES} menit tanpa keputusan, tahanannya saya lepas ya.`,
        dedupeKey: `request-expired-pelelang:${request.id}`,
      });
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
  return expired;
}

export async function getPartnerRequest(id: string): Promise<PartnerRequestRecord | null> {
  return findPartnerRequest(getDb(), id);
}
