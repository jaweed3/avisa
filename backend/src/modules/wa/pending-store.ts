import { and, desc, eq, gt, lt, sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import { waPendingActions } from "../../db/schema/wa";
import type { AuthActor } from "../../lib/auth-guard";
import { newId } from "../../shared/id";
import { PENDING_ACTION_TTL_MINUTES } from "../../shared/limits";
import { type PendingKind, validatePendingPayload } from "./pending-kinds";
import { clampSummary, summarizePendingAction } from "./pending-summary";

export type PendingStatus = "pending" | "consumed" | "cancelled" | "failed" | "expired";

export type PendingFinalStatus = Exclude<PendingStatus, "pending" | "expired">;

export interface PendingActionRecord {
  id: string;
  actorId: string;
  role: string;
  kind: PendingKind;
  summary: string;
  payload: Record<string, unknown>;
  status: PendingStatus;
  result: string | null;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
}

/** Masa berlaku konfirmasi manusia (menit). */
export const PENDING_TTL_MINUTES = PENDING_ACTION_TTL_MINUTES;

function toRecord(row: typeof waPendingActions.$inferSelect): PendingActionRecord {
  return {
    id: row.id,
    actorId: row.actorId,
    role: row.role,
    kind: row.kind as PendingKind,
    summary: row.summary,
    payload: (row.payload ?? {}) as Record<string, unknown>,
    status: (row.status ?? "pending") as PendingStatus,
    result: row.result ?? null,
    expiresAt: row.expiresAt,
    consumedAt: row.consumedAt ?? null,
    createdAt: row.createdAt,
  };
}

/** Serialisasi kanonik (key terurut) supaya perbandingan payload tidak bergantung urutan key. */
export function canonicalPayload(payload: Record<string, unknown>): string {
  const sorted = Object.fromEntries(Object.entries(payload).sort(([a], [b]) => a.localeCompare(b)));
  return JSON.stringify(sorted);
}

/**
 * Catat permintaan konfirmasi manusia (dipanggil tool `action.request`).
 * Permintaan dengan kind+payload sama yang masih menunggu dipakai ulang.
 */
export async function createPendingAction(
  actor: AuthActor,
  input: { kind: PendingKind; payload: Record<string, unknown> },
  now: Date = new Date(),
): Promise<PendingActionRecord> {
  const db = getDb();
  const payload = validatePendingPayload(input.kind, input.payload);
  const summary = clampSummary(await summarizePendingAction(input.kind, payload));

  const pending = await listPendingActions(actor.userId, now);
  const same = pending.find(
    (row) => row.kind === input.kind && canonicalPayload(row.payload) === canonicalPayload(payload),
  );
  if (same) {
    const updated = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM wa_pending_actions WHERE id = ${same.id} FOR UPDATE`);
      const [row] = await tx
        .select()
        .from(waPendingActions)
        .where(eq(waPendingActions.id, same.id));
      if (!row || row.status !== "pending" || row.expiresAt <= now) return false;
      await tx
        .update(waPendingActions)
        .set({ summary, payload })
        .where(eq(waPendingActions.id, same.id));
      return true;
    });
    if (updated) return { ...same, summary, payload };
  }

  const id = newId();
  const expiresAt = new Date(now.getTime() + PENDING_TTL_MINUTES * 60_000);
  await db.insert(waPendingActions).values({
    id,
    actorId: actor.userId,
    role: actor.role,
    kind: input.kind,
    summary,
    payload,
    status: "pending",
    expiresAt,
    createdAt: now,
  });
  return {
    id,
    actorId: actor.userId,
    role: actor.role,
    kind: input.kind,
    summary,
    payload,
    status: "pending",
    result: null,
    expiresAt,
    consumedAt: null,
    createdAt: now,
  };
}

/** Tandai permintaan yang lewat masa berlaku sebagai expired. */
async function sweepExpired(now: Date): Promise<void> {
  await getDb()
    .update(waPendingActions)
    .set({ status: "expired" })
    .where(and(eq(waPendingActions.status, "pending"), lt(waPendingActions.expiresAt, now)));
}

export async function listPendingActions(
  actorId: string,
  now: Date = new Date(),
): Promise<PendingActionRecord[]> {
  await sweepExpired(now);
  const rows = await getDb()
    .select()
    .from(waPendingActions)
    .where(and(eq(waPendingActions.actorId, actorId), eq(waPendingActions.status, "pending")))
    .orderBy(desc(waPendingActions.createdAt));
  return rows.map(toRecord);
}

/**
 * Semua pending satu peran. Pelelang hanya satu orang, tetapi pending bisa
 * tercatat atas id fallback WA sebelum akun web-nya ada; keputusan yang sama
 * harus tetap terlihat dan bisa dijawab dari kanal mana pun.
 */
export async function listPendingActionsByRole(
  role: string,
  now: Date = new Date(),
): Promise<PendingActionRecord[]> {
  await sweepExpired(now);
  const rows = await getDb()
    .select()
    .from(waPendingActions)
    .where(and(eq(waPendingActions.role, role), eq(waPendingActions.status, "pending")))
    .orderBy(desc(waPendingActions.createdAt));
  return rows.map(toRecord);
}

/** Apakah aktor pernah punya permintaan kedaluwarsa (untuk menjelaskan ke pengguna). */
export async function hasExpiredPendingAction(
  actorId: string,
  now: Date = new Date(),
): Promise<boolean> {
  const rows = await getDb()
    .select({ id: waPendingActions.id })
    .from(waPendingActions)
    .where(
      and(
        eq(waPendingActions.actorId, actorId),
        eq(waPendingActions.status, "expired"),
        gt(waPendingActions.expiresAt, new Date(now.getTime() - 24 * 60 * 60_000)),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * Klaim atomik satu permintaan (pending → consumed). Hanya satu pemanggil yang
 * menang walau dua balasan "YA" datang bersamaan.
 */
export async function claimPendingAction(id: string, now: Date): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM wa_pending_actions WHERE id = ${id} FOR UPDATE`);
    const [row] = await tx.select().from(waPendingActions).where(eq(waPendingActions.id, id));
    if (!row || row.status !== "pending" || row.expiresAt <= now) return false;
    await tx
      .update(waPendingActions)
      .set({ status: "consumed", consumedAt: now })
      .where(eq(waPendingActions.id, id));
    return true;
  });
}

/** Tutup satu permintaan dengan status akhir + hasilnya. */
export async function finishPending(
  id: string,
  patch: { status: PendingFinalStatus; result: string },
  now: Date,
  fromStatuses: PendingStatus[] = ["pending", "consumed"],
): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM wa_pending_actions WHERE id = ${id} FOR UPDATE`);
    const [row] = await tx.select().from(waPendingActions).where(eq(waPendingActions.id, id));
    if (!row || !fromStatuses.includes(row.status as PendingStatus)) return false;
    await tx
      .update(waPendingActions)
      .set({ ...patch, consumedAt: now })
      .where(eq(waPendingActions.id, id));
    return true;
  });
}
