import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { newId } from "../../shared/id";
import type { DemandInput, PartnerDemand } from "../../shared/schemas";
import { partnerDemands } from "../schema";
import type { Executor } from "../types";
import { toDemand } from "./mappers";

export interface DemandFilter {
  partnerId?: string;
  activeOnly?: boolean;
}

export async function findDemands(
  exec: Executor,
  filter: DemandFilter = {},
): Promise<PartnerDemand[]> {
  const conditions = [
    filter.partnerId ? eq(partnerDemands.partnerId, filter.partnerId) : undefined,
    filter.activeOnly ? eq(partnerDemands.active, true) : undefined,
  ].filter((c) => c !== undefined);
  const rows = conditions.length
    ? await exec
        .select()
        .from(partnerDemands)
        .where(conditions.length === 1 ? conditions[0] : and(...conditions))
    : await exec.select().from(partnerDemands);
  return rows.map(toDemand);
}

async function findMatchingDemandRows(
  exec: Executor,
  partnerId: string,
  species: string | null,
  grade: string,
): Promise<Array<typeof partnerDemands.$inferSelect>> {
  // species NULL = semua spesies; MySQL tidak menganggap dua NULL sama di unique key,
  // jadi kita ambil semua baris cocok (terbaru lebih dulu) untuk mencegah duplikat NULL.
  return exec
    .select()
    .from(partnerDemands)
    .where(
      and(
        eq(partnerDemands.partnerId, partnerId),
        species === null ? isNull(partnerDemands.species) : eq(partnerDemands.species, species),
        eq(partnerDemands.grade, grade),
      ),
    )
    .orderBy(desc(partnerDemands.createdAt));
}

/** Simpan kebutuhan mitra; kalau kombinasi mitra+spesies+grade sudah ada, barisnya diperbarui. */
export async function saveDemand(exec: Executor, input: DemandInput): Promise<PartnerDemand> {
  const matches = await findMatchingDemandRows(exec, input.partnerId, input.species, input.grade);
  const existing = matches[0];
  if (existing) {
    await exec
      .update(partnerDemands)
      .set({
        kgPerDay: input.kgPerDay,
        maxPricePerKg: input.maxPricePerKg,
        active: input.active,
      })
      .where(eq(partnerDemands.id, existing.id));
    if (matches.length > 1) {
      const duplicateIds = matches.slice(1).map((r) => r.id);
      await exec.delete(partnerDemands).where(inArray(partnerDemands.id, duplicateIds));
    }
    return {
      ...toDemand(existing),
      kgPerDay: input.kgPerDay,
      maxPricePerKg: input.maxPricePerKg,
      active: input.active,
    };
  }
  const id = newId();
  await exec.insert(partnerDemands).values({
    id,
    partnerId: input.partnerId,
    species: input.species,
    grade: input.grade,
    kgPerDay: input.kgPerDay,
    maxPricePerKg: input.maxPricePerKg,
    active: input.active,
  });
  return {
    id,
    partnerId: input.partnerId,
    species: input.species,
    grade: input.grade,
    kgPerDay: input.kgPerDay,
    maxPricePerKg: input.maxPricePerKg,
    active: input.active,
  };
}
