import { eq } from "drizzle-orm";
import { getDb } from "./db/client";
import { outbox } from "./db/schema";

export async function listOutbox() {
  return getDb().select().from(outbox).where(eq(outbox.status, "simulated"));
}
