import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import type { DealStatus } from "../../shared/status";
import { toDeal, type DealRecord } from "./mappers";
import { deals } from "../schema";
import type { Executor } from "../types";

export interface NewDealRow {
  id: string;
  offerId: string;
  batchId: string;
  partnerId: string;
  kg: number;
  pricePerKg: number;
  receivable: number;
  paidAmount: number;
  ticketCode: string | null;
  pickupLocation: string | null;
  pickupDeadlineAt: Date | null;
  status: DealStatus;
}

export interface SettlePatch {
  actualKg: number;
  receivable: number;
  paidAmount: number;
}

export async function insertDeal(exec: Executor, row: NewDealRow): Promise<NewDealRow> {
  await exec.insert(deals).values(row);
  return row;
}

export async function findDeals(exec: Executor, partnerId?: string): Promise<DealRecord[]> {
  const rows = partnerId
    ? await exec.select().from(deals).where(eq(deals.partnerId, partnerId))
    : await exec.select().from(deals);
  return rows.map(toDeal);
}

export async function findDeal(exec: Executor, id: string): Promise<DealRecord | null> {
  const [row] = await exec.select().from(deals).where(eq(deals.id, id));
  return row ? toDeal(row) : null;
}

export async function findDealForUpdate(exec: Executor, id: string): Promise<DealRecord | null> {
  await exec.execute(sql`SELECT id FROM deals WHERE id = ${id} FOR UPDATE`);
  return findDeal(exec, id);
}

/** Kilo yang sudah terkunci di satu batch: dasar perhitungan reservasi stok. */
export async function findLockedDealsByBatch(
  exec: Executor,
  batchId: string,
): Promise<DealRecord[]> {
  const rows = await exec
    .select()
    .from(deals)
    .where(and(eq(deals.batchId, batchId), eq(deals.status, "locked")));
  return rows.map(toDeal);
}

/** Deal terkunci yang sudah lewat batas waktu reservasi: bahan pelepasan otomatis. */
export async function findLockedDealsCreatedBefore(
  exec: Executor,
  before: Date,
): Promise<DealRecord[]> {
  const rows = await exec
    .select()
    .from(deals)
    .where(and(eq(deals.status, "locked"), lt(deals.createdAt, before)));
  return rows.map(toDeal);
}

/** Batalkan deal terkunci: stok dilepas dan piutang dinolkan. */
export async function markDealCancelled(exec: Executor, id: string): Promise<void> {
  await exec.update(deals).set({ status: "cancelled", receivable: 0 }).where(eq(deals.id, id));
}

export async function markDealSettled(
  exec: Executor,
  id: string,
  patch: SettlePatch,
): Promise<void> {
  await exec
    .update(deals)
    .set({ ...patch, status: "settled" })
    .where(eq(deals.id, id));
}

export async function updateDealPaidAmount(
  exec: Executor,
  id: string,
  paidAmount: number,
): Promise<void> {
  await exec.update(deals).set({ paidAmount }).where(eq(deals.id, id));
}

/** Deal hari operasional yang mengikat kapasitas: terkunci atau sudah settle. */
export async function findCapacityDealsCreatedBetween(
  exec: Executor,
  start: Date,
  end: Date,
): Promise<DealRecord[]> {
  const rows = await exec
    .select()
    .from(deals)
    .where(
      and(
        inArray(deals.status, ["locked", "settled"]),
        gte(deals.createdAt, start),
        lt(deals.createdAt, end),
      ),
    );
  return rows.map(toDeal);
}
