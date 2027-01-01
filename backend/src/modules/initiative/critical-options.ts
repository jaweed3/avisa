import { subtotalKg } from "../../shared/money";
import { findDemands } from "../../db/repo/demands";
import { type CriticalBatchAlertRecord } from "../../db/repo/initiative";
import type { BatchRecord } from "../../db/repo/mappers";
import { findPartners } from "../../db/repo/partners";
import { findWaitingWaitlist, type PartnerWaitlistRecord } from "../../db/repo/requests";
import type { Executor } from "../../db/types";
import type { Grade, Partner } from "../../shared/schemas";
import { negoFloor } from "../allocation/allocate";
import { demandWindowFor, offerPriceFor } from "../demand/demand";
import { formatKg, formatRupiah } from "../offers/messages";
import { freeCapacityKg, remainingDemandKg, usedPartnerCapacity } from "../partners/capacity";

export const EPSILON = 1e-9;
export const CRITICAL_BATCH_THRESHOLD_MINUTES = 60;
export const CRITICAL_BATCH_COOLDOWN_MINUTES = 30;
export const CRITICAL_BATCH_DAILY_MAX = 20;

export interface RescueOption {
  partner: Partner;
  waitlist: PartnerWaitlistRecord | null;
  grade: Grade;
  kg: number;
  pricePerKg: number;
  subtotal: number;
  downgrade: boolean;
  belowFloor: boolean;
}

export interface CriticalBatchAlertResult {
  alert: CriticalBatchAlertRecord;
  batch: BatchRecord;
  option: RescueOption;
  backup: RescueOption | null;
  message: string;
}

export interface CriticalBatchScanResult {
  alerts: CriticalBatchAlertResult[];
  scanned: number;
  skipped: number;
}

export interface CriticalBatchScanOptions {
  now?: Date;
  thresholdMinutes?: number;
  cooldownMinutes?: number;
  dailyMax?: number;
  enabled?: boolean;
}

function normalizeSpecies(raw: string): string {
  return raw.toLowerCase().trim().replace(/\s+/g, " ");
}

export function signatureOf(batch: BatchRecord, freeKg: number, option: RescueOption): string {
  return [
    batch.id,
    batch.species,
    batch.grade,
    freeKg.toFixed(3),
    option.partner.id,
    option.kg.toFixed(3),
    option.pricePerKg,
    option.downgrade ? "downgrade" : "same-grade",
  ].join(":");
}

export async function buildOptions(
  exec: Executor,
  batch: BatchRecord,
  freeKg: number,
  now: Date,
  hasActiveOffer: boolean,
  tentativeUsedKg: Map<string, number> = new Map(),
): Promise<RescueOption[]> {
  const [partnerList, demands, used, waiting] = await Promise.all([
    findPartners(exec),
    findDemands(exec),
    usedPartnerCapacity(exec, { now }),
    findWaitingWaitlist(exec, now),
  ]);
  const targetGrades: Grade[] = batch.grade === "A" && !hasActiveOffer ? ["A", "B"] : [batch.grade];
  const options: RescueOption[] = [];

  for (const grade of targetGrades) {
    const downgrade = grade !== batch.grade;
    for (const partner of partnerList) {
      if (batch.boundPartnerId && batch.boundPartnerId !== partner.id) continue;
      if (!partner.grades.includes(grade)) continue;
      const pseudoBatch = {
        id: batch.id,
        species: batch.species,
        kg: batch.kg,
        grade,
        askPricePerKg: downgrade ? null : batch.askPricePerKg,
      };
      const window = demandWindowFor(partner, pseudoBatch, demands);
      const usedKg = (used.get(partner.id) ?? 0) + (tentativeUsedKg.get(partner.id) ?? 0);
      const capacityFreeKg = freeCapacityKg(partner.capacityKg, usedKg);
      if (capacityFreeKg <= EPSILON) continue;
      const waitlist =
        waiting.find(
          (entry) =>
            entry.partnerId === partner.id &&
            normalizeSpecies(entry.species) === normalizeSpecies(batch.species) &&
            (entry.grade === null || entry.grade === grade) &&
            !(entry.lastStockSignature ?? "").includes(`${batch.id}:`),
        ) ?? null;
      const demandRemainingKg = remainingDemandKg(capacityFreeKg, window.kgPerDay, usedKg);
      const kgCap = waitlist ? Math.min(capacityFreeKg, waitlist.remainingKg) : demandRemainingKg;
      const kg = Math.min(freeKg, kgCap);
      if (kg <= EPSILON) continue;
      const quotePrice = offerPriceFor(partner, pseudoBatch);
      const ceiling = window.ceilingPricePerKg > 0 ? window.ceilingPricePerKg : partner.basePrice;
      const pricePerKg =
        waitlist?.proposedPricePerKg ?? Math.min(quotePrice, waitlist?.maxPricePerKg ?? ceiling);
      if (pricePerKg <= 0) continue;
      // Tanpa antrean dan tanpa kebutuhan yang cocok, mitra tidak diusulkan
      // hanya karena kapasitasnya kosong.
      if (!waitlist && window.kgPerDay <= 0) continue;
      options.push({
        partner,
        waitlist,
        grade,
        kg,
        pricePerKg,
        subtotal: subtotalKg(kg, pricePerKg),
        downgrade,
        belowFloor: pricePerKg < negoFloor(quotePrice, partner.tengkulakPrice),
      });
    }
  }

  return options.sort((a, b) => {
    const aWait = a.waitlist ? a.waitlist.seq : Number.POSITIVE_INFINITY;
    const bWait = b.waitlist ? b.waitlist.seq : Number.POSITIVE_INFINITY;
    if (aWait !== bWait) return aWait - bWait;
    const coverage = b.kg / freeKg - a.kg / freeKg;
    if (Math.abs(coverage) > EPSILON) return coverage;
    if (a.downgrade !== b.downgrade) return a.downgrade ? 1 : -1;
    return b.pricePerKg - a.pricePerKg;
  });
}

export function alertMessage(input: {
  batch: BatchRecord;
  freeKg: number;
  remaining: number;
  option: RescueOption;
  backup: RescueOption | null;
}): string {
  const { batch, freeKg, remaining, option, backup } = input;
  const consequence =
    batch.grade === "A"
      ? ` Kalau lewat sekitar ${remaining} menit lagi, grade A-nya habis dan turun ke B.`
      : ` Kalau lewat sekitar ${remaining} menit lagi, jendela segarnya habis.`;
  const waitlistText = option.waitlist ? " Mitra ini sedang antre untuk ikan itu." : "";
  const downgradeText = option.downgrade
    ? " Pilihan ini termasuk turun grade ke B dulu, jadi perlu keputusan Bapak/Ibu."
    : "";
  const floorText = option.belowFloor
    ? " Harganya di bawah kisaran yang biasa saya setujui sendiri, jadi belum saya tawarkan."
    : "";
  const backupText = backup
    ? ` Cadangannya ${backup.partner.name} ${formatKg(backup.kg)} di ${formatRupiah(backup.pricePerKg)}/kg.`
    : "";
  return (
    `Untuk Bapak/Ibu pelelang: sisa ${batch.species} grade ${batch.grade} ${formatKg(freeKg)} ` +
    `belum teralokasi, sisa segarnya sekitar ${remaining} menit.${consequence}\n\n` +
    `Pilihan utama saya ${option.partner.name} ${formatKg(option.kg)} ` +
    `di ${formatRupiah(option.pricePerKg)}/kg, subtotalnya *${formatRupiah(option.subtotal)}*.` +
    `${waitlistText}${downgradeText}${floorText}${backupText}\n\n` +
    "Stoknya belum saya tahan dan belum saya tawarkan. Balas YA kalau pilihan utama " +
    "ditawarkan ke mitranya, atau TIDAK kalau belum bisa ya."
  );
}

/** Tutup alert yang masa keputusannya lewat. Diam tidak pernah jadi izin. */
