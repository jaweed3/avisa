import { and, count, gte, eq, inArray, lt } from "drizzle-orm";
import type { AuditContext } from "../../shared/agent";
import { newId } from "../../shared/id";
import { events } from "../schema";
import type { Executor } from "../types";

export async function logEvent(
  exec: Executor,
  type: string,
  entityId: string,
  payload: unknown,
  ctx?: AuditContext,
): Promise<void> {
  await exec.insert(events).values({
    id: newId(),
    type,
    entityId,
    payload,
    actorRole: ctx?.actorRole ?? null,
    actorId: ctx?.actorId ?? null,
    runId: ctx?.runId ?? null,
  });
}

export interface EventRecord {
  type: string;
  entityId: string;
  createdAt: Date;
  payload: unknown;
}

/** Event untuk sekumpulan entitas, mis. riwayat koreksi timbang deal satu mitra. */
export async function findEventsByEntityIds(
  exec: Executor,
  entityIds: string[],
): Promise<EventRecord[]> {
  if (entityIds.length === 0) return [];
  const rows = await exec.select().from(events).where(inArray(events.entityId, entityIds));
  return rows.map((row) => ({
    type: row.type,
    entityId: row.entityId,
    createdAt: row.createdAt,
    payload: row.payload,
  }));
}

/** Jumlah event satu tipe sejak waktu tertentu (mis. auto-approve hari ini). */
/** Jumlah event satu tipe di dalam satu rentang waktu (mis. satu hari operasional). */
export async function countEventsBetween(
  exec: Executor,
  type: string,
  start: Date,
  end: Date,
): Promise<number> {
  const [row] = await exec
    .select({ total: count() })
    .from(events)
    .where(and(eq(events.type, type), gte(events.createdAt, start), lt(events.createdAt, end)));
  return Number(row?.total ?? 0);
}
