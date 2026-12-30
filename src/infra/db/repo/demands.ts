import { and, eq, isNull } from "drizzle-orm";
import { newId } from "../../../shared/id";
import type { DemandInput, PartnerDemand } from "../../../shared/schemas";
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

async function findDemandRow(
  exec: Executor,
  partnerId: string,
  species: string | null,
  grade: string,
): Promise<typeof partnerDemands.$inferSelect | null> {
  // species NULL = semua spesies; MySQL tidak menganggap dua NULL sama di unique key,
  // jadi pencocokan baris dilakukan eksplisit di sini.
  const [row] = await exec
    .select()
    .from(partnerDemands)
    .where(
      and(
        eq(partnerDemands.partnerId, partnerId),
        species === null ? isNull(partnerDemands.species) : eq(partnerDemands.species, species),
        eq(partnerDemands.grade, grade),
      ),
    );
  return row ?? null;
}

/** Simpan kebutuhan mitra; kalau kombinasi mitra+spesies+grade sudah ada, barisnya diperbarui. */
export async function saveDemand(exec: Executor, input: DemandInput): Promise<PartnerDemand> {
  const existing = await findDemandRow(exec, input.partnerId, input.species, input.grade);
  if (existing) {
    await exec
      .update(partnerDemands)
      .set({
        kgPerDay: input.kgPerDay,
        maxPricePerKg: input.maxPricePerKg,
        active: input.active,
      })
      .where(eq(partnerDemands.id, existing.id));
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
