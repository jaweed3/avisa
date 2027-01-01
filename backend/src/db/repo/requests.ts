import { and, desc, eq, gt, inArray, lt, sql } from "drizzle-orm";
import { partnerRequestLines, partnerRequests } from "../schema";
import type { Executor } from "../types";

export type PartnerRequestStatus = "quoted" | "hold" | "approved" | "rejected" | "expired";
export type PartnerRequestRecord = Omit<typeof partnerRequests.$inferSelect, "status"> & {
  status: PartnerRequestStatus;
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
  quoteExpiresAt: Date;
  holdExpiresAt: Date | null;
}

function toRequest(row: typeof partnerRequests.$inferSelect): PartnerRequestRecord {
  return { ...row, status: row.status as PartnerRequestStatus };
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
    .where(eq(partnerRequests.status, "hold"))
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
