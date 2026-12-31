import type { Grade, Partner, PartnerDemand } from "../../shared/schemas";

export interface SupplyBatch {
  id: string;
  species: string;
  kg: number;
  grade: Grade;
  askPricePerKg: number | null;
}

/** Sisa kebutuhan harian satu mitra untuk satu batch. */
export interface DemandWindow {
  kgPerDay: number;
  ceilingPricePerKg: number;
}

export function demandMatches(demand: PartnerDemand, species: string, grade: Grade): boolean {
  if (!demand.active || demand.grade !== grade) return false;
  return demand.species === null || demand.species.toLowerCase() === species.toLowerCase();
}

/**
 * Kebutuhan mitra untuk satu batch.
 *
 * - Ada demand yang cocok: kg/hari dijumlahkan, plafon harga = harga dasar mitra
 *   (tetap jadi batas wajar walau demand menulis angka lebih tinggi).
 * - Mitra belum pernah punya baris demand sama sekali: perilaku lama, permintaan
 *   tak terbatas dibatasi kapasitas harian dan harga dasarnya.
 * - Punya baris demand tapi semuanya nonaktif atau tidak cocok spesies/grade
 *   batch ini: tidak ditawari. Menonaktifkan demand harus benar-benar mematikan.
 */
export function demandWindowFor(
  partner: Partner,
  batch: SupplyBatch,
  demands: PartnerDemand[],
): DemandWindow {
  const own = demands.filter((demand) => demand.partnerId === partner.id);
  const matching = own.filter((demand) => demandMatches(demand, batch.species, batch.grade));
  if (matching.length > 0) {
    return {
      kgPerDay: matching.reduce((sum, demand) => sum + demand.kgPerDay, 0),
      ceilingPricePerKg: Math.min(
        partner.basePrice,
        Math.max(...matching.map((demand) => demand.maxPricePerKg)),
      ),
    };
  }
  if (own.length === 0) {
    return { kgPerDay: Number.POSITIVE_INFINITY, ceilingPricePerKg: partner.basePrice };
  }
  return { kgPerDay: 0, ceilingPricePerKg: 0 };
}

/**
 * Harga penawaran per mitra: harga minta pengepul kalau batch punya, kalau
 * tidak disusun dari harga dasar mitra dengan dua pembanding.
 *
 * - Harga minta pengepul (`askPricePerKg`) dipakai apa adanya.
 * - Harga kemarin = pembanding atas. Kalau kemarin lebih rendah, harga ikut
 *   turun ke harga kemarin; kalau kemarin lebih tinggi, harga ditahan di harga
 *   dasar (tidak menaikkan penawaran tanpa dasar harga hari ini).
 * - Harga tengkulak = pembanding bawah. Penawaran tidak pernah turun di bawah
 *   `tengkulak x 1,05`, batas yang sama dengan `negoFloor`, supaya pelelang
 *   tidak menjual di bawah harga pasar tengkulak.
 *
 * Akibatnya kalau batas bawah tengkulak melebihi plafon mitra
 * (`demandWindowFor`: min(harga dasar, plafon demand)), mitra itu tersaring
 * oleh `canServe`: lebih baik dilewati daripada ditawari di bawah pasar.
 */
export function offerPriceFor(partner: Partner, batch: SupplyBatch): number {
  if (batch.askPricePerKg !== null) return batch.askPricePerKg;
  const reference = Math.min(partner.basePrice, partner.yesterdayPrice);
  const tengkulakFloor = Math.ceil(partner.tengkulakPrice * 1.05);
  return Math.max(reference, tengkulakFloor);
}

/** Mitra bisa ditawari batch ini kalau grade cocok, ada sisa kebutuhan, dan harga masuk plafonnya. */
export function canServe(partner: Partner, batch: SupplyBatch, window: DemandWindow): boolean {
  if (window.kgPerDay <= 0) return false;
  if (!partner.grades.includes(batch.grade)) return false;
  return offerPriceFor(partner, batch) <= window.ceilingPricePerKg;
}
