import { timingSafeEqual } from "node:crypto";
import { env } from "../config/env";
import { ForbiddenError } from "../shared/errors";

function sameKey(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Tolak request tanpa header `x-internal-key` yang cocok saat AI_SERVICE_KEY diisi. */
export function checkInternalKey(headers: Headers): void {
  if (!env.AI_SERVICE_KEY) return;
  const provided = headers.get("x-internal-key") ?? "";
  if (!sameKey(provided, env.AI_SERVICE_KEY)) {
    throw new ForbiddenError("Header x-internal-key tidak valid.", "INVALID_INTERNAL_KEY");
  }
}
