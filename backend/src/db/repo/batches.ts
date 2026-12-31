import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import type { Grade, Ice } from "../../shared/schemas";
import type { BatchStatus } from "../../shared/status";
import { toBatch, type BatchRecord } from "./mappers";
import { batches } from "../schema";
import type { Executor } from "../types";

export interface NewBatchRow {
  id: string;
  species: string;
  kg: number;
  grade: Grade;
  ice: Ice;
  status: BatchStatus;
  askPricePerKg: number | null;
  /** Terikat ke satu mitra (utang/langganan): tidak boleh dialokasikan bebas. */
  boundPartnerId: string | null;
  boundReason: string | null;
  originLabel: string | null;
  conditionNote: string | null;
  photos: string[];
  landedAt: Date;
}

export interface BatchUpdatePatch {
  species?: string;
  kg?: number;
  ice?: Ice;
  askPricePerKg?: number | null;
  originLabel?: string | null;
  conditionNote?: string | null;
  photos?: string[];
}

export async function insertBatches(exec: Executor, rows: NewBatchRow[]): Promise<NewBatchRow[]> {
  if (rows.length === 0) return [];
  await exec.insert(batches).values(rows);
  return rows;
}

export async function findBatchesByIds(exec: Executor, ids: string[]): Promise<BatchRecord[]> {
  if (ids.length === 0) return [];
  const rows = await exec.select().from(batches).where(inArray(batches.id, ids));
  return rows.map(toBatch);
}

export async function findBatch(exec: Executor, id: string): Promise<BatchRecord | null> {
  const [row] = await exec.select().from(batches).where(eq(batches.id, id));
  return row ? toBatch(row) : null;
}

/** Batch yang masuk dalam satu rentang waktu (mis. satu hari operasional). */
export async function findBatchesLandedBetween(
  exec: Executor,
  start: Date,
  end: Date,
): Promise<BatchRecord[]> {
  const rows = await exec
    .select()
    .from(batches)
    .where(and(gte(batches.landedAt, start), lt(batches.landedAt, end)));
  return rows.map(toBatch);
}

/** Batch grade A yang masih layak dipantau kesegarannya untuk turun grade. */
export async function findGradeABatches(exec: Executor): Promise<BatchRecord[]> {
  const rows = await exec.select().from(batches).where(eq(batches.grade, "A"));
  return rows.map(toBatch);
}

/** Semua batch: bahan laporan batch gagal dan turun grade. */
export async function findAllBatches(exec: Executor): Promise<BatchRecord[]> {
  const rows = await exec.select().from(batches);
  return rows.map(toBatch);
}

/** Turunkan grade batch (mutu jatuh): nilai tersimpan, bukan keputusan LLM. */
export async function updateBatchGrade(exec: Executor, id: string, grade: Grade): Promise<void> {
  await exec.update(batches).set({ grade }).where(eq(batches.id, id));
}

export async function updateBatchFields(
  exec: Executor,
  id: string,
  patch: BatchUpdatePatch,
): Promise<void> {
  const values: Partial<typeof batches.$inferInsert> = {};
  if (patch.species !== undefined) values.species = patch.species;
  if (patch.kg !== undefined) values.kg = patch.kg;
  if (patch.ice !== undefined) values.ice = patch.ice;
  if (patch.askPricePerKg !== undefined) values.askPricePerKg = patch.askPricePerKg;
  if (patch.originLabel !== undefined) values.originLabel = patch.originLabel;
  if (patch.conditionNote !== undefined) values.conditionNote = patch.conditionNote;
  if (patch.photos !== undefined) values.photos = patch.photos;
  if (Object.keys(values).length === 0) return;
  await exec.update(batches).set(values).where(eq(batches.id, id));
}

export async function deleteBatchRow(exec: Executor, id: string): Promise<void> {
  await exec.delete(batches).where(eq(batches.id, id));
}

/** Kunci baris batch sampai transaksi selesai: reservasi stok diputuskan database. */
export async function lockBatchRow(exec: Executor, id: string): Promise<void> {
  await exec.execute(sql`SELECT id FROM batches WHERE id = ${id} FOR UPDATE`);
}
