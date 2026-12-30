import { saveDemand } from "./repo/demands";
import { getDb } from "./client";
import { partners } from "./schema";

export const SEED_PARTNERS = [
  {
    id: "partner-resto-bahari",
    name: "Resto Bahari",
    kind: "resto",
    capacityKg: 60,
    grades: "A",
    basePrice: 32000,
    yesterdayPrice: 30000,
    tengkulakPrice: 26000,
  },
  {
    id: "partner-resto-layar",
    name: "Resto Layar",
    kind: "resto",
    capacityKg: 50,
    grades: "A",
    basePrice: 30000,
    yesterdayPrice: 29000,
    tengkulakPrice: 26000,
  },
  {
    id: "partner-pasar-segar",
    name: "Pasar Segar",
    kind: "pasar",
    capacityKg: 80,
    grades: "A",
    basePrice: 29000,
    yesterdayPrice: 28000,
    tengkulakPrice: 25500,
  },
  {
    id: "partner-pasar-subuh",
    name: "Pasar Subuh",
    kind: "pasar",
    capacityKg: 60,
    grades: "A",
    basePrice: 28000,
    yesterdayPrice: 27500,
    tengkulakPrice: 25000,
  },
  {
    id: "partner-pengolah-pindang",
    name: "Pengolah Pindang",
    kind: "pengolah",
    capacityKg: 100,
    grades: "B",
    basePrice: 12000,
    yesterdayPrice: 11500,
    tengkulakPrice: 9000,
  },
  {
    id: "partner-pengolah-abon",
    name: "Pengolah Abon",
    kind: "pengolah",
    capacityKg: 60,
    grades: "B",
    basePrice: 11000,
    yesterdayPrice: 10500,
    tengkulakPrice: 8500,
  },
  {
    id: "partner-umkm-sambal",
    name: "UMKM Sambal",
    kind: "umkm",
    capacityKg: 40,
    grades: "B",
    basePrice: 10000,
    yesterdayPrice: 9800,
    tengkulakPrice: 8000,
  },
] as const;

/**
 * Kebutuhan harian mitra demo. Mitra lama dapat demand seluas kapasitas & harga dasarnya
 * supaya alokasi demo tidak berubah; mitra baru (pengolah abon, UMKM) menunjukkan
 * kebutuhan yang berbeda: grade B, kg/hari terbatas, dan plafon harga sendiri.
 */
export const SEED_DEMANDS = [
  {
    partnerId: "partner-resto-bahari",
    species: null,
    grade: "A",
    kgPerDay: 60,
    maxPricePerKg: 32000,
  },
  {
    partnerId: "partner-resto-layar",
    species: null,
    grade: "A",
    kgPerDay: 50,
    maxPricePerKg: 30000,
  },
  {
    partnerId: "partner-resto-layar",
    species: "kakap",
    grade: "A",
    kgPerDay: 20,
    maxPricePerKg: 34000,
  },
  {
    partnerId: "partner-pasar-segar",
    species: null,
    grade: "A",
    kgPerDay: 80,
    maxPricePerKg: 29000,
  },
  {
    partnerId: "partner-pasar-subuh",
    species: null,
    grade: "A",
    kgPerDay: 60,
    maxPricePerKg: 28000,
  },
  {
    partnerId: "partner-pengolah-pindang",
    species: null,
    grade: "B",
    kgPerDay: 100,
    maxPricePerKg: 12000,
  },
  {
    partnerId: "partner-pengolah-abon",
    species: null,
    grade: "B",
    kgPerDay: 60,
    maxPricePerKg: 12000,
  },
  {
    partnerId: "partner-umkm-sambal",
    species: null,
    grade: "B",
    kgPerDay: 40,
    maxPricePerKg: 11000,
  },
] as const;

export async function seedPartners(): Promise<void> {
  const db = getDb();
  for (const p of SEED_PARTNERS) {
    await db
      .insert(partners)
      .values({ ...p })
      .onDuplicateKeyUpdate({ set: { name: p.name } });
  }
  for (const d of SEED_DEMANDS) {
    await saveDemand(db, {
      partnerId: d.partnerId,
      species: d.species,
      grade: d.grade,
      kgPerDay: d.kgPerDay,
      maxPricePerKg: d.maxPricePerKg,
      active: true,
    });
  }
}
