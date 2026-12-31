import { eq } from "drizzle-orm";
import { dayClosings } from "../schema";
import type { Executor } from "../types";

/** Satu penutupan hari operasional: snapshot laporan yang sudah dibekukan. */
export interface DayClosingRecord {
  businessDate: string;
  report: unknown;
  closedBy: string | null;
  closedAt: Date;
  createdAt: Date;
}

export interface NewDayClosingRow {
  businessDate: string;
  report: unknown;
  closedBy: string | null;
  closedAt: Date;
}

export async function findDayClosing(
  exec: Executor,
  businessDate: string,
): Promise<DayClosingRecord | null> {
  const [row] = await exec
    .select()
    .from(dayClosings)
    .where(eq(dayClosings.businessDate, businessDate));
  if (!row) return null;
  return {
    businessDate: row.businessDate,
    report: row.report,
    closedBy: row.closedBy,
    closedAt: row.closedAt,
    createdAt: row.createdAt,
  };
}

export async function insertDayClosing(exec: Executor, row: NewDayClosingRow): Promise<void> {
  await exec.insert(dayClosings).values({
    businessDate: row.businessDate,
    report: row.report,
    closedBy: row.closedBy,
    closedAt: row.closedAt,
  });
}
