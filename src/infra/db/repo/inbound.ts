import { eq, sql } from "drizzle-orm";
import { newId } from "../../../shared/id";
import { inboundMessages } from "../schema";
import type { Executor } from "../types";
import { toInbound, type InboundRecord } from "./mappers";

export interface NewInboundInput {
  waMessageId: string;
  fromPhone: string;
  text: string;
}

export async function findInboundByWaMessageId(
  exec: Executor,
  waMessageId: string,
): Promise<InboundRecord | null> {
  const [row] = await exec
    .select()
    .from(inboundMessages)
    .where(eq(inboundMessages.waMessageId, waMessageId));
  return row ? toInbound(row) : null;
}

/**
 * Idempoten lewat wa_message_id unik: pesan WhatsApp yang sama tidak diproses dua kali.
 * Baris yang sudah ada dipertahankan; `inserted` false kalau pesan ini duplikat.
 */
export async function insertInboundMessage(
  exec: Executor,
  input: NewInboundInput,
): Promise<{ inserted: boolean; id: string }> {
  const id = newId();
  await exec
    .insert(inboundMessages)
    .values({ id, ...input, status: "received", receivedAt: new Date() })
    .onDuplicateKeyUpdate({ set: { id: sql`id` } });
  const row = await findInboundByWaMessageId(exec, input.waMessageId);
  const storedId = row?.id ?? id;
  return { inserted: storedId === id, id: storedId };
}

export async function markInboundHandled(
  exec: Executor,
  id: string,
  patch: { partnerId: string; offerId: string; action: string },
): Promise<void> {
  await exec
    .update(inboundMessages)
    .set({
      status: "handled",
      partnerId: patch.partnerId,
      offerId: patch.offerId,
      action: patch.action,
      error: null,
    })
    .where(eq(inboundMessages.id, id));
}

/** Pesan tidak diproses (nomor tidak dikenal, teks tidak dikenali); alasannya disimpan di error. */
export async function markInboundIgnored(
  exec: Executor,
  id: string,
  reason: string,
): Promise<void> {
  await exec
    .update(inboundMessages)
    .set({ status: "ignored", error: reason })
    .where(eq(inboundMessages.id, id));
}

export async function markInboundFailed(exec: Executor, id: string, error: string): Promise<void> {
  await exec
    .update(inboundMessages)
    .set({ status: "failed", error })
    .where(eq(inboundMessages.id, id));
}
