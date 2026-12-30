import { and, count, gte, eq } from "drizzle-orm";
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

/** Jumlah event satu tipe sejak waktu tertentu (mis. auto-approve hari ini). */
export async function countEventsSince(exec: Executor, type: string, since: Date): Promise<number> {
  const [row] = await exec
    .select({ total: count() })
    .from(events)
    .where(and(eq(events.type, type), gte(events.createdAt, since)));
  return Number(row?.total ?? 0);
}
