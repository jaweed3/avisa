import type { Grade, Partner } from "../../shared/schemas";

export interface AllocatableBatch {
  id: string;
  species: string;
  kg: number;
  grade: Grade;
}

export interface AllocationLineDraft {
  batchId: string;
  partnerId: string;
  partnerName: string;
  kg: number;
  pricePerKg: number;
  yesterdayPrice: number;
  tengkulakPrice: number;
  reason: string;
}

/** Domain murni: bagi batch ke mitra yang grade-nya cocok, kapasitas cukup, harga tertinggi dulu. */
export function allocate(
  batch: AllocatableBatch,
  partners: Partner[],
  usedCapacity: Map<string, number> = new Map(),
): AllocationLineDraft[] {
  const eligible = partners
    .filter((p) => p.grades.includes(batch.grade))
    .sort((a, b) => b.basePrice - a.basePrice);
  let remaining = batch.kg;
  const lines: AllocationLineDraft[] = [];
  for (const partner of eligible) {
    if (remaining <= 0) break;
    const free = partner.capacityKg - (usedCapacity.get(partner.id) ?? 0);
    if (free <= 0) continue;
    const kg = Math.min(remaining, free);
    lines.push({
      batchId: batch.id,
      partnerId: partner.id,
      partnerName: partner.name,
      kg,
      pricePerKg: partner.basePrice,
      yesterdayPrice: partner.yesterdayPrice,
      tengkulakPrice: partner.tengkulakPrice,
      reason:
        `Grade ${batch.grade} cocok untuk ${partner.kind} ${partner.name}, ` +
        `kapasitas bebas ${free} kg, harga Rp${partner.basePrice}/kg ` +
        `(kemarin Rp${partner.yesterdayPrice}, tengkulak Rp${partner.tengkulakPrice}).`,
    });
    remaining -= kg;
    usedCapacity.set(partner.id, (usedCapacity.get(partner.id) ?? 0) + kg);
  }
  return lines;
}

/** Batas bawah nego yang boleh dijawab agent tanpa naik ke pelelang. */
export function negoFloor(basePrice: number, tengkulakPrice: number): number {
  return Math.ceil(Math.max(basePrice * 0.9, tengkulakPrice * 1.05));
}
