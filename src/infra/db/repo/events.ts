import { newId } from "../../../shared/id";
import { events } from "../schema";
import type { Executor } from "../types";

export async function logEvent(
  exec: Executor,
  type: string,
  entityId: string,
  payload: unknown,
): Promise<void> {
  await exec.insert(events).values({ id: newId(), type, entityId, payload });
}
