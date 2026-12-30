import { eq } from "drizzle-orm";
import { idempotencyKeys } from "../schema";
import type { Executor } from "../types";

export interface IdempotencyRecord {
  key: string;
  route: string;
  method: string;
  status: number;
  response: unknown;
}

export async function findIdempotencyKey(
  exec: Executor,
  key: string,
): Promise<IdempotencyRecord | null> {
  const [row] = await exec.select().from(idempotencyKeys).where(eq(idempotencyKeys.key, key));
  if (!row) return null;
  return {
    key: row.key,
    route: row.route,
    method: row.method,
    status: row.status,
    response: row.response,
  };
}

export async function saveIdempotencyKey(exec: Executor, record: IdempotencyRecord): Promise<void> {
  await exec.insert(idempotencyKeys).values({
    key: record.key,
    route: record.route,
    method: record.method,
    status: record.status,
    response: record.response,
  });
}
