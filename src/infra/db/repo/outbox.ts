import { eq } from "drizzle-orm";
import { newId } from "../../../shared/id";
import { outbox } from "../schema";
import type { Executor } from "../types";

export interface OutboxMessageInput {
  partnerId: string;
  channel: string;
  text: string;
  dedupeKey: string;
  status: string;
}

/** Idempoten lewat dedupe_key unik: pesan yang sama tidak masuk dua kali. */
export async function insertOutboxMessage(
  exec: Executor,
  message: OutboxMessageInput,
): Promise<void> {
  await exec
    .insert(outbox)
    .values({ id: newId(), ...message })
    .onDuplicateKeyUpdate({ set: { status: message.status } });
}

export async function findSimulatedOutbox(exec: Executor) {
  return exec.select().from(outbox).where(eq(outbox.status, "simulated"));
}
