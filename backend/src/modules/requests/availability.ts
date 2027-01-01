import { sumCommittedKgByBatch } from "../../db/repo/allocations";
import { findBatchesLandedBetween } from "../../db/repo/batches";
import { findDemands } from "../../db/repo/demands";
import type { BatchRecord } from "../../db/repo/mappers";
import { findPartner } from "../../db/repo/partners";
import type { PartnerRequestRecord } from "../../db/repo/requests";
import type { Executor } from "../../db/types";
import { NotFoundError } from "../../shared/errors";
import type { Grade, Partner } from "../../shared/schemas";
import { negoFloor } from "../allocation/allocate";
import { byUrgency, remainingMinutes } from "../allocation/freshness";
import { demandWindowFor, offerPriceFor } from "../demand/demand";
import { formatKg, formatRupiah } from "../offers/messages";
import {
  freeCapacityKg,
  jakartaDayRange,
  remainingDemandKg,
  usedPartnerCapacity,
} from "../partners/capacity";
import { subtotalLines } from "../../shared/money";

export const REQUEST_QUOTE_MINUTES = 15;
export const REQUEST_HOLD_MINUTES = 15;
export const WAITLIST_OFFER_MINUTES = 15;
export const EPSILON = 1e-9;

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

export interface QuoteLine {
  batch: BatchRecord;
  kg: number;
  pricePerKg: number;
  floor: number;
}

export interface Availability {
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

export function normalizeSpecies(raw: string): string {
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

const KNOWN_SPECIES = [
  "tongkol",
  "cakalang",
  "kakap",
  "bandeng",
  "lemuru",
  "kembung",
  "tuna",
  "layang",
  "selar",
  "udang",
  "cumi",
  "kerapu",
  "bawal",
  "patin",
  "lele",
  "nila",
  "mas",
  "gurame",
  "tenggiri",
  "baronang",
];

export function canonicalSpecies(raw: string, batches: BatchRecord[]): string {
  const normalized = normalizeSpecies(raw);
  const known = [
    ...new Set([...KNOWN_SPECIES, ...batches.map((batch) => normalizeSpecies(batch.species))]),
  ];
  if (known.includes(normalized)) return normalized;
  const close = known
    .map((species) => ({ species, distance: editDistance(normalized, species) }))
    .filter((item) => item.distance <= 2)
    .sort((a, b) => a.distance - b.distance)[0];
  return close?.species ?? normalized;
}

export async function loadAvailability(
  exec: Executor,
  partnerId: string,
  now: Date,
): Promise<Availability> {
  const partner = await findPartner(exec, partnerId);
  if (!partner) throw new NotFoundError("Mitra tidak ditemukan.", "PARTNER_NOT_FOUND");
  const { start, end } = jakartaDayRange(now);
  // Quote/hold 15 menit boleh menyeberang tengah malam; batch kemarin yang
  // masih segar tetap terlihat, filter kesegaran yang membuang yang basi.
  const batches = await findBatchesLandedBetween(
    exec,
    new Date(start.getTime() - 24 * 60 * 60_000),
    end,
  );
  const demands = await findDemands(exec, { partnerId });
  const used = await usedPartnerCapacity(exec, { now });
  const committed = await sumCommittedKgByBatch(
    exec,
    batches.map((batch) => batch.id),
  );
  const usedKg = used.get(partnerId) ?? 0;
  return {
    partner,
    capacityFreeKg: freeCapacityKg(partner.capacityKg, usedKg),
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
  if (matching.length === 0) {
    // Tanpa konfigurasi demand sama sekali, permintaan eksplisit mitra tetap
    // dilayani sebatas kapasitas. Demand yang ada tapi nonaktif/tidak cocok
    // berarti mitra mematikan jalur itu, jadi tidak ditawari.
    return availability.demands.length === 0 ? availability.capacityFreeKg : 0;
  }
  const kgPerDay = matching.reduce((sum, demand) => sum + demand.kgPerDay, 0);
  return remainingDemandKg(availability.capacityFreeKg, kgPerDay, availability.usedKg);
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

export function selectLines(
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

export function summarizeLines(lines: QuoteLine[]): {
  kg: number;
  pricePerKg: number;
  subtotal: number;
} {
  const kg = lines.reduce((sum, line) => sum + line.kg, 0);
  const subtotal = subtotalLines(lines);
  return { kg, pricePerKg: kg > 0 ? Math.round(subtotal / kg) : 0, subtotal };
}

export function alternativesFor(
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

export function quoteMessage(input: {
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
