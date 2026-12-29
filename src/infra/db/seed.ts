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
] as const;

export async function seedPartners(): Promise<void> {
  const db = getDb();
  for (const p of SEED_PARTNERS) {
    await db
      .insert(partners)
      .values({ ...p })
      .onDuplicateKeyUpdate({ set: { name: p.name } });
  }
}
