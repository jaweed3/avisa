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

/**
 * Kandidat alokasi: mitra yang sudah lolos filter grade, kebutuhan, dan harga.
 * `freeKg` adalah sisa kg yang masih boleh diisi dan dikurangi allocate() saat dipakai,
 * jadi satu daftar kandidat bisa dipakai untuk beberapa batch berurutan.
 */
export interface AllocationCandidate {
  partner: Partner;
  freeKg: number;
  offerPricePerKg: number;
}

/** Domain murni: bagi batch ke kandidat dengan harga penawaran tertinggi dulu. */
export function allocate(
  batch: AllocatableBatch,
  candidates: AllocationCandidate[],
): AllocationLineDraft[] {
  const eligible = candidates
    .filter((candidate) => candidate.partner.grades.includes(batch.grade) && candidate.freeKg > 0)
    .sort(
      (a, b) => b.offerPricePerKg - a.offerPricePerKg || b.partner.basePrice - a.partner.basePrice,
    );
  let remaining = batch.kg;
  const lines: AllocationLineDraft[] = [];
  for (const candidate of eligible) {
    if (remaining <= 0) break;
    const partner = candidate.partner;
    const kg = Math.min(remaining, candidate.freeKg);
    if (kg <= 0) continue;
    lines.push({
      batchId: batch.id,
      partnerId: partner.id,
      partnerName: partner.name,
      kg,
      pricePerKg: candidate.offerPricePerKg,
      yesterdayPrice: partner.yesterdayPrice,
      tengkulakPrice: partner.tengkulakPrice,
      reason:
        `Grade ${batch.grade} cocok untuk ${partner.kind} ${partner.name}, ` +
        `kapasitas bebas ${candidate.freeKg} kg. Harga penawaran Rp${candidate.offerPricePerKg}/kg ` +
        `disusun dengan pembanding harga kemarin Rp${partner.yesterdayPrice}/kg dan ` +
        `harga tengkulak Rp${partner.tengkulakPrice}/kg.`,
    });
    remaining -= kg;
    candidate.freeKg -= kg;
  }
  return lines;
}

/** Batas bawah nego yang boleh dijawab agent tanpa naik ke pelelang. */
export function negoFloor(basePrice: number, tengkulakPrice: number): number {
  return Math.ceil(Math.max(basePrice * 0.9, tengkulakPrice * 1.05));
}
