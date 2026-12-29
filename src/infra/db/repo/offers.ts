import { and, eq, inArray, lt, sql } from "drizzle-orm";
import type { OfferStatus } from "../../../shared/status";
import { toOffer, type OfferRecord } from "./mappers";
import { offers } from "../schema";
import type { Executor } from "../types";

export interface NewOfferRow {
  id: string;
  allocationId: string;
  batchId: string;
  partnerId: string;
  kg: number;
  pricePerKg: number;
  status: OfferStatus;
  deadlineAt: Date;
}

export interface OfferFilter {
  allocationId?: string;
  batchId?: string;
  partnerId?: string;
}

export async function insertOffers(exec: Executor, rows: NewOfferRow[]): Promise<NewOfferRow[]> {
  if (rows.length === 0) return [];
  await exec.insert(offers).values(rows);
  return rows;
}

export async function findOffers(exec: Executor, filter: OfferFilter = {}): Promise<OfferRecord[]> {
  const conditions = [
    filter.allocationId ? eq(offers.allocationId, filter.allocationId) : undefined,
    filter.batchId ? eq(offers.batchId, filter.batchId) : undefined,
    filter.partnerId ? eq(offers.partnerId, filter.partnerId) : undefined,
  ].filter((c) => c !== undefined);
  const query = exec.select().from(offers);
  const rows = conditions.length
    ? await query.where(conditions.length === 1 ? conditions[0] : and(...conditions))
    : await query;
  return rows.map(toOffer);
}

export async function findOffer(exec: Executor, id: string): Promise<OfferRecord | null> {
  const [row] = await exec.select().from(offers).where(eq(offers.id, id));
  return row ? toOffer(row) : null;
}

/** Baca ulang offer di dalam transaksi: transisi status diputuskan dari state terkunci. */
export async function findOfferForUpdate(exec: Executor, id: string): Promise<OfferRecord | null> {
  await exec.execute(sql`SELECT id FROM offers WHERE id = ${id} FOR UPDATE`);
  return findOffer(exec, id);
}

/** Filter di database, bukan filter di memori: hanya offer yang benar-benar lewat deadline. */
export async function findExpirableOffers(exec: Executor, now: Date): Promise<OfferRecord[]> {
  const rows = await exec
    .select()
    .from(offers)
    .where(and(inArray(offers.status, ["sent", "negotiating"]), lt(offers.deadlineAt, now)));
  return rows.map(toOffer);
}

export async function setOfferStatus(
  exec: Executor,
  id: string,
  status: OfferStatus,
): Promise<void> {
  await exec.update(offers).set({ status }).where(eq(offers.id, id));
}
