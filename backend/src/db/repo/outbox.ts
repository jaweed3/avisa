import { and, asc, eq, inArray, like, lt, sql } from "drizzle-orm";
import { newId } from "../../shared/id";
import type { OutboxStatus } from "../../shared/status";
import { outbox } from "../schema";
import type { Executor } from "../types";
import { toOutbox, type OutboxRecord } from "./mappers";

/** Batas percobaan kirim sebelum baris ditandai failed. */
export const OUTBOX_MAX_ATTEMPTS = 3;

export interface OutboxMessageInput {
  partnerId: string;
  /** Nomor tujuan spesifik; null/undefined = alamat default partnerId. */
  targetPhone?: string | null;
  /** Chat Telegram tujuan spesifik; null/undefined = alamat default partnerId. */
  targetChatId?: string | null;
  channel: string;
  text: string;
  dedupeKey: string;
  status: OutboxStatus;
}

/**
 * Idempoten lewat dedupe_key unik: kalau baris dengan dedupe_key sama sudah ada,
 * baris lama dipertahankan apa adanya (status, attempts, error tidak ditimpa).
 */
export async function insertOutboxMessage(
  exec: Executor,
  message: OutboxMessageInput,
): Promise<void> {
  await exec
    .insert(outbox)
    .values({
      id: newId(),
      ...message,
      targetPhone: message.targetPhone ?? null,
      targetChatId: message.targetChatId ?? null,
    })
    .onDuplicateKeyUpdate({ set: { id: sql`id` } });
}

/** Kunci dedupe outbox berawalan tertentu untuk satu penerima (cek pesan baru). */
export async function listOutboxDedupeKeys(
  exec: Executor,
  partnerId: string,
  prefix: string,
): Promise<Set<string>> {
  const rows = await exec
    .select({ dedupeKey: outbox.dedupeKey })
    .from(outbox)
    .where(and(eq(outbox.partnerId, partnerId), like(outbox.dedupeKey, `${prefix}%`)));
  return new Set(rows.map((row) => row.dedupeKey));
}

export async function findOutboxByDedupeKey(
  exec: Executor,
  dedupeKey: string,
): Promise<OutboxRecord | null> {
  const [row] = await exec.select().from(outbox).where(eq(outbox.dedupeKey, dedupeKey));
  return row ? toOutbox(row) : null;
}

/**
 * Klaim baris pending untuk dikirim: kunci baris dengan SKIP LOCKED supaya dua
 * worker tidak mengirim pesan yang sama, lalu naikkan attempts. Panggil di dalam transaksi.
 */
export async function claimPendingOutbox(
  exec: Executor,
  limit = 10,
  channel = "whatsapp",
): Promise<OutboxRecord[]> {
  const rows = await exec
    .select()
    .from(outbox)
    .where(
      and(
        eq(outbox.status, "pending"),
        eq(outbox.channel, channel),
        lt(outbox.attempts, OUTBOX_MAX_ATTEMPTS),
      ),
    )
    .orderBy(
      asc(outbox.createdAt),
      // Intro perkenalan tiba sebelum pesan lain di detik yang sama.
      sql`CASE WHEN ${outbox.dedupeKey} LIKE 'onboarding:%' THEN 0 ELSE 1 END`,
    )
    .limit(limit)
    .for("update", { skipLocked: true });
  if (rows.length === 0) return [];
  const claimed = rows.map(toOutbox);
  await exec
    .update(outbox)
    .set({ attempts: sql`${outbox.attempts} + 1` })
    .where(
      inArray(
        outbox.id,
        claimed.map((row) => row.id),
      ),
    );
  return claimed.map((row) => ({ ...row, attempts: row.attempts + 1 }));
}

export async function markOutboxSent(exec: Executor, id: string, sentAt: Date): Promise<void> {
  await exec.update(outbox).set({ status: "sent", sentAt, error: null }).where(eq(outbox.id, id));
}

export async function markOutboxFailed(exec: Executor, id: string, error: string): Promise<void> {
  await exec.update(outbox).set({ status: "failed", error }).where(eq(outbox.id, id));
}

/** Kembalikan ke antrean untuk dicoba lagi; attempts tidak di-reset. */
export async function requeueOutbox(exec: Executor, id: string, error: string): Promise<void> {
  await exec.update(outbox).set({ status: "pending", error }).where(eq(outbox.id, id));
}
