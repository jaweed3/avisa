import { findDraftAllocationLinesCreatedBetween } from "../../db/repo/allocations";
import { findCapacityDealsCreatedBetween } from "../../db/repo/deals";
import { findActiveOffers } from "../../db/repo/offers";
import { heldRequestKgByPartner } from "../../db/repo/requests";
import type { Executor } from "../../db/types";
import { ConflictError } from "../../shared/errors";
import type { Partner } from "../../shared/schemas";

const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;
const EPSILON = 1e-9;

/** Batas hari operasional Asia/Jakarta sebagai instant UTC untuk query database. */
export function jakartaDayRange(now = new Date()): { start: Date; end: Date } {
  const jakarta = new Date(now.getTime() + JAKARTA_OFFSET_MS);
  const start =
    Date.UTC(jakarta.getUTCFullYear(), jakarta.getUTCMonth(), jakarta.getUTCDate()) -
    JAKARTA_OFFSET_MS;
  return { start: new Date(start), end: new Date(start + 24 * 60 * 60 * 1000) };
}

export interface UsedCapacityOptions {
  now?: Date;
  /** Alokasi draft yang sedang di-approve tidak dihitung dua kali. */
  excludeAllocationId?: string;
}

/**
 * Kapasitas mitra adalah kapasitas per hari. Yang mengikat kapasitas:
 * draft alokasi hari ini, offer aktif (sent/negotiating), dan deal hari ini.
 * Offer rejected/expired dan deal cancelled membebaskan kapasitas lagi.
 * Pemanggil yang mengubah komitmen harus mengunci baris partners dulu
 * (lockPartnerRows) supaya dua rencana bersamaan tidak membaca sisa yang sama.
 */
export async function usedPartnerCapacity(
  exec: Executor,
  options: UsedCapacityOptions = {},
): Promise<Map<string, number>> {
  const { start, end } = jakartaDayRange(options.now);
  const draftLines = await findDraftAllocationLinesCreatedBetween(
    exec,
    start,
    end,
    options.excludeAllocationId,
  );
  const activeOffers = await findActiveOffers(exec);
  const deals = await findCapacityDealsCreatedBetween(exec, start, end);
  const heldRequests = await heldRequestKgByPartner(exec);

  const used = new Map<string, number>();
  const add = (partnerId: string, kg: number) =>
    used.set(partnerId, (used.get(partnerId) ?? 0) + kg);

  for (const line of draftLines) add(line.partnerId, line.kg);
  for (const offer of activeOffers) {
    add(offer.partnerId, Math.min(offer.negotiatedKg ?? offer.kg, offer.kg));
  }
  for (const deal of deals) add(deal.partnerId, deal.actualKg ?? deal.kg);
  for (const [partnerId, kg] of heldRequests) add(partnerId, kg);
  return used;
}

export function freeCapacityKg(capacityKg: number, usedKg: number): number {
  return Math.max(0, capacityKg - usedKg);
}

/** Sisa demand harian: tidak pernah melebihi sisa kapasitas maupun sisa kuota demand. */
export function remainingDemandKg(
  capacityFreeKg: number,
  kgPerDay: number,
  usedKg: number,
): number {
  return Math.max(0, Math.min(capacityFreeKg, kgPerDay - usedKg));
}

/** Tolak komitmen baru yang melewati sisa kapasitas harian mitra. */
export function assertCapacityAvailable(
  partners: Partner[],
  used: Map<string, number>,
  lines: Array<{ partnerId: string; kg: number }>,
): void {
  const wanted = new Map<string, number>();
  for (const line of lines) {
    wanted.set(line.partnerId, (wanted.get(line.partnerId) ?? 0) + line.kg);
  }
  for (const [partnerId, kg] of wanted) {
    const partner = partners.find((p) => p.id === partnerId);
    if (!partner)
      throw new ConflictError(`Mitra ${partnerId} tidak ditemukan.`, "PARTNER_NOT_FOUND");
    const free = freeCapacityKg(partner.capacityKg, used.get(partnerId) ?? 0);
    if (kg > free + EPSILON) {
      throw new ConflictError(
        `Kapasitas ${partner.name} hari ini tersisa ${Math.max(0, free)} kg, ` +
          `rencana butuh ${kg} kg. Susun ulang rencana alokasi.`,
        "CAPACITY_EXCEEDED",
      );
    }
  }
}
