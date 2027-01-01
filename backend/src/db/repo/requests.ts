import { and, asc, desc, eq, gt, gte, inArray, lt, sql } from "drizzle-orm";
import { partnerRequestLines, partnerRequests, partnerWaitlist } from "../schema";
import type { Executor } from "../types";

export type PartnerRequestStatus =
  "quoted" | "hold" | "approved" | "rejected" | "expired" | "cancelled";
export type PartnerRequestSource = "direct" | "waitlist_full" | "waitlist_partial";
export type PartnerRequestRecord = Omit<
  typeof partnerRequests.$inferSelect,
  "status" | "source"
> & {
  status: PartnerRequestStatus;
  source: PartnerRequestSource;
};
export type PartnerWaitlistStatus = "waiting" | "matched" | "fulfilled" | "cancelled" | "expired";
export type PartnerWaitlistRecord = Omit<typeof partnerWaitlist.$inferSelect, "status"> & {
  status: PartnerWaitlistStatus;
};
export type PartnerRequestLineRecord = typeof partnerRequestLines.$inferSelect;

export interface NewPartnerRequestRow {
  id: string;
  partnerId: string;
  species: string;
  grade: string;
  requestedKg: number;
  fulfilledKg: number;
  pricePerKg: number;
  subtotal: number;
  proposedPricePerKg: number | null;
  belowFloor: boolean;
  status: PartnerRequestStatus;
  source?: PartnerRequestSource;
  waitlistId?: string | null;
  quoteExpiresAt: Date;
  holdExpiresAt: Date | null;
}

function toRequest(row: typeof partnerRequests.$inferSelect): PartnerRequestRecord {
  return {
    ...row,
    status: row.status as PartnerRequestStatus,
    source: row.source as PartnerRequestSource,
  };
}

function toWaitlist(row: typeof partnerWaitlist.$inferSelect): PartnerWaitlistRecord {
  return { ...row, status: row.status as PartnerWaitlistStatus };
}

export async function insertPartnerRequest(
  exec: Executor,
  row: NewPartnerRequestRow,
  lines: Array<{ id: string; batchId: string; kg: number; pricePerKg: number }>,
): Promise<void> {
  await exec.insert(partnerRequests).values(row);
  if (lines.length > 0) {
    await exec
      .insert(partnerRequestLines)
      .values(lines.map((line) => ({ ...line, requestId: row.id })));
  }
}

export async function findPartnerRequest(
  exec: Executor,
  id: string,
): Promise<PartnerRequestRecord | null> {
  const [row] = await exec.select().from(partnerRequests).where(eq(partnerRequests.id, id));
  return row ? toRequest(row) : null;
}

export async function findPartnerRequestForUpdate(
  exec: Executor,
  id: string,
): Promise<PartnerRequestRecord | null> {
  await exec.execute(sql`SELECT id FROM partner_requests WHERE id = ${id} FOR UPDATE`);
  return findPartnerRequest(exec, id);
}

export async function findRequestLines(
  exec: Executor,
  requestId: string,
): Promise<PartnerRequestLineRecord[]> {
  return exec
    .select()
    .from(partnerRequestLines)
    .where(eq(partnerRequestLines.requestId, requestId));
}

/** Quote/hold aktif terbaru milik mitra, untuk balasan AMBIL yang deterministik. */
export async function findActivePartnerRequest(
  exec: Executor,
  partnerId: string,
  now: Date,
): Promise<PartnerRequestRecord | null> {
  const rows = await exec
    .select()
    .from(partnerRequests)
    .where(
      and(
        eq(partnerRequests.partnerId, partnerId),
        inArray(partnerRequests.status, ["quoted", "hold"]),
        gt(partnerRequests.fulfilledKg, 0),
      ),
    )
    .orderBy(desc(partnerRequests.createdAt));
  const active = rows
    .map(toRequest)
    .find((row) =>
      row.status === "hold"
        ? row.holdExpiresAt !== null && row.holdExpiresAt > now
        : row.quoteExpiresAt > now,
    );
  return active ?? null;
}

/** Semua quote/hold aktif milik mitra, terbaru dulu. */
export async function findActivePartnerRequests(
  exec: Executor,
  partnerId: string,
  now: Date,
): Promise<PartnerRequestRecord[]> {
  const rows = await exec
    .select()
    .from(partnerRequests)
    .where(
      and(
        eq(partnerRequests.partnerId, partnerId),
        inArray(partnerRequests.status, ["quoted", "hold"]),
      ),
    )
    .orderBy(desc(partnerRequests.createdAt));
  return rows
    .map(toRequest)
    .filter((row) =>
      row.status === "hold"
        ? row.holdExpiresAt !== null && row.holdExpiresAt > now
        : row.quoteExpiresAt > now,
    );
}

export async function replaceRequestLines(
  exec: Executor,
  requestId: string,
  lines: Array<{ id: string; batchId: string; kg: number; pricePerKg: number }>,
): Promise<void> {
  await exec.delete(partnerRequestLines).where(eq(partnerRequestLines.requestId, requestId));
  if (lines.length > 0) {
    await exec.insert(partnerRequestLines).values(lines.map((line) => ({ ...line, requestId })));
  }
}

export async function updatePartnerRequest(
  exec: Executor,
  id: string,
  patch: Partial<{
    fulfilledKg: number;
    pricePerKg: number;
    subtotal: number;
    belowFloor: boolean;
    status: PartnerRequestStatus;
    quoteExpiresAt: Date;
    holdExpiresAt: Date | null;
    decidedAt: Date | null;
  }>,
  now: Date,
): Promise<void> {
  await exec
    .update(partnerRequests)
    .set({ ...patch, updatedAt: now })
    .where(eq(partnerRequests.id, id));
}

/** Kg batch yang sedang ditahan permintaan mitra menunggu keputusan pelelang. */
export async function sumHeldRequestKgByBatch(
  exec: Executor,
  batchIds: string[],
  excludeRequestId?: string,
): Promise<Map<string, number>> {
  const totals = new Map<string, number>();
  if (batchIds.length === 0) return totals;
  const rows = await exec
    .select({
      batchId: partnerRequestLines.batchId,
      kg: sql<number>`coalesce(sum(${partnerRequestLines.kg}), 0)`,
    })
    .from(partnerRequestLines)
    .innerJoin(partnerRequests, eq(partnerRequestLines.requestId, partnerRequests.id))
    .where(
      and(
        eq(partnerRequests.status, "hold"),
        inArray(partnerRequestLines.batchId, batchIds),
        ...(excludeRequestId ? [sql`${partnerRequests.id} <> ${excludeRequestId}`] : []),
      ),
    )
    .groupBy(partnerRequestLines.batchId);
  for (const row of rows) totals.set(row.batchId, Number(row.kg));
  return totals;
}

/** Kapasitas yang terikat tahanan permintaan mitra per mitra. */
export async function heldRequestKgByPartner(exec: Executor): Promise<Map<string, number>> {
  const rows = await exec
    .select({
      partnerId: partnerRequests.partnerId,
      kg: sql<number>`coalesce(sum(${partnerRequests.fulfilledKg}), 0)`,
    })
    .from(partnerRequests)
    .where(
      sql`${partnerRequests.status} = 'hold' OR (${partnerRequests.status} = 'quoted' AND ${partnerRequests.source} = 'waitlist_partial')`,
    )
    .groupBy(partnerRequests.partnerId);
  return new Map(rows.map((row) => [row.partnerId, Number(row.kg)]));
}

export async function findExpiredHeldRequests(
  exec: Executor,
  now: Date,
): Promise<PartnerRequestRecord[]> {
  const rows = await exec
    .select()
    .from(partnerRequests)
    .where(and(eq(partnerRequests.status, "hold"), lt(partnerRequests.holdExpiresAt, now)));
  return rows.map(toRequest);
}

export async function findQuotedRequestsAfter(
  exec: Executor,
  partnerId: string,
  after: Date,
): Promise<PartnerRequestRecord[]> {
  const rows = await exec
    .select()
    .from(partnerRequests)
    .where(
      and(
        eq(partnerRequests.partnerId, partnerId),
        eq(partnerRequests.status, "quoted"),
        gt(partnerRequests.quoteExpiresAt, after),
      ),
    )
    .orderBy(desc(partnerRequests.createdAt));
  return rows.map(toRequest);
}

export interface NewPartnerWaitlistRow {
  id: string;
  partnerId: string;
  species: string;
  grade: string | null;
  requestedKg: number;
  remainingKg: number;
  proposedPricePerKg: number | null;
  maxPricePerKg: number | null;
  status: PartnerWaitlistStatus;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export async function insertPartnerWaitlist(
  exec: Executor,
  row: NewPartnerWaitlistRow,
): Promise<void> {
  await exec.insert(partnerWaitlist).values(row);
}

export async function findPartnerWaitlist(
  exec: Executor,
  id: string,
): Promise<PartnerWaitlistRecord | null> {
  const [row] = await exec.select().from(partnerWaitlist).where(eq(partnerWaitlist.id, id));
  return row ? toWaitlist(row) : null;
}

export async function findPartnerWaitlistForUpdate(
  exec: Executor,
  id: string,
): Promise<PartnerWaitlistRecord | null> {
  await exec.execute(sql`SELECT id FROM partner_waitlist WHERE id = ${id} FOR UPDATE`);
  return findPartnerWaitlist(exec, id);
}

/** Antrean aktif mitra untuk spesies yang sama, untuk dedupe dan koreksi. */
export async function findActiveWaitlistForPartnerSpecies(
  exec: Executor,
  partnerId: string,
  species: string,
  now: Date,
): Promise<PartnerWaitlistRecord | null> {
  const rows = await exec
    .select()
    .from(partnerWaitlist)
    .where(
      and(
        eq(partnerWaitlist.partnerId, partnerId),
        eq(partnerWaitlist.species, species),
        inArray(partnerWaitlist.status, ["waiting", "matched"]),
        gt(partnerWaitlist.expiresAt, now),
      ),
    )
    .orderBy(asc(partnerWaitlist.seq));
  return rows[0] ? toWaitlist(rows[0]) : null;
}

export async function findActiveWaitlistForPartner(
  exec: Executor,
  partnerId: string,
  now: Date,
): Promise<PartnerWaitlistRecord[]> {
  const rows = await exec
    .select()
    .from(partnerWaitlist)
    .where(
      and(
        eq(partnerWaitlist.partnerId, partnerId),
        inArray(partnerWaitlist.status, ["waiting", "matched"]),
        gt(partnerWaitlist.expiresAt, now),
      ),
    )
    .orderBy(asc(partnerWaitlist.seq));
  return rows.map(toWaitlist);
}

/** Semua antrean menunggu, urut waktu meminta lalu id supaya adil dan stabil. */
export async function findWaitingWaitlist(
  exec: Executor,
  now: Date,
): Promise<PartnerWaitlistRecord[]> {
  const rows = await exec
    .select()
    .from(partnerWaitlist)
    .where(and(eq(partnerWaitlist.status, "waiting"), gt(partnerWaitlist.expiresAt, now)))
    .orderBy(asc(partnerWaitlist.seq));
  return rows.map(toWaitlist);
}

export async function updatePartnerWaitlist(
  exec: Executor,
  id: string,
  patch: Partial<{
    grade: string | null;
    requestedKg: number;
    remainingKg: number;
    proposedPricePerKg: number | null;
    maxPricePerKg: number | null;
    status: PartnerWaitlistStatus;
    matchedRequestId: string | null;
    lastStockSignature: string | null;
    notBefore: Date | null;
    expiresAt: Date;
  }>,
  now: Date,
): Promise<void> {
  await exec
    .update(partnerWaitlist)
    .set({ ...patch, updatedAt: now })
    .where(eq(partnerWaitlist.id, id));
}

export async function findExpiredWaitlist(
  exec: Executor,
  now: Date,
): Promise<PartnerWaitlistRecord[]> {
  const rows = await exec
    .select()
    .from(partnerWaitlist)
    .where(
      and(
        inArray(partnerWaitlist.status, ["waiting", "matched"]),
        lt(partnerWaitlist.expiresAt, now),
      ),
    )
    .orderBy(asc(partnerWaitlist.seq));
  return rows.map(toWaitlist);
}

/** Tawaran sebagian antrean yang jendela jawab mitranya sudah lewat. */
export async function findExpiredWaitlistPartialOffers(
  exec: Executor,
  now: Date,
): Promise<PartnerRequestRecord[]> {
  const rows = await exec
    .select()
    .from(partnerRequests)
    .where(
      and(
        eq(partnerRequests.status, "quoted"),
        eq(partnerRequests.source, "waitlist_partial"),
        lt(partnerRequests.quoteExpiresAt, now),
      ),
    )
    .orderBy(asc(partnerRequests.createdAt), asc(partnerRequests.id));
  return rows.map(toRequest);
}

/** Quote direct yang baru dibuat dan masih berlaku, untuk balasan ANTRI. */
export async function findRecentDirectQuotes(
  exec: Executor,
  partnerId: string,
  since: Date,
  now: Date,
): Promise<PartnerRequestRecord[]> {
  const rows = await exec
    .select()
    .from(partnerRequests)
    .where(
      and(
        eq(partnerRequests.partnerId, partnerId),
        eq(partnerRequests.status, "quoted"),
        eq(partnerRequests.source, "direct"),
        gte(partnerRequests.createdAt, since),
        gt(partnerRequests.quoteExpiresAt, now),
      ),
    )
    .orderBy(desc(partnerRequests.createdAt), desc(partnerRequests.id));
  return rows.map(toRequest);
}

/** Quote direct lewat masa berlaku, untuk ditutup scheduler. */
export async function findExpiredDirectQuotes(
  exec: Executor,
  now: Date,
): Promise<PartnerRequestRecord[]> {
  const rows = await exec
    .select()
    .from(partnerRequests)
    .where(
      and(
        eq(partnerRequests.status, "quoted"),
        eq(partnerRequests.source, "direct"),
        lt(partnerRequests.quoteExpiresAt, now),
      ),
    )
    .orderBy(asc(partnerRequests.createdAt), asc(partnerRequests.id));
  return rows.map(toRequest);
}
