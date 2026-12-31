import type { NewBatchRow } from "../../db/repo/batches";
import type { BatchRecord } from "../../db/repo/mappers";
import { remainingMinutes, urgency } from "../../modules/allocation/freshness";
import type { SupplyItem } from "../../modules/allocation/service";
import type { FailedBatch } from "../../modules/reporting/service";
import { iso } from "./iso";

export function serializeBatch(b: BatchRecord | NewBatchRow) {
  return {
    id: b.id,
    species: b.species,
    kg: b.kg,
    grade: b.grade,
    ice: b.ice,
    status: b.status,
    ask_price_per_kg: b.askPricePerKg ?? null,
    bound_partner_id: b.boundPartnerId ?? null,
    bound_reason: b.boundReason ?? null,
    origin_label: b.originLabel ?? null,
    condition_note: b.conditionNote ?? null,
    photos: Array.isArray(b.photos) ? b.photos : [],
    landed_at: iso(b.landedAt),
    created_at: iso("createdAt" in b ? b.createdAt : b.landedAt),
  };
}

export function serializeSupplyItem(item: SupplyItem, now = new Date()) {
  const fresh = {
    grade: item.batch.grade,
    ice: item.batch.ice,
    landedAt: item.batch.landedAt,
  };
  return {
    batch: serializeBatch(item.batch),
    allocated_kg: item.allocatedKg,
    remaining_kg: item.remainingKg,
    freshness_minutes_left: remainingMinutes(fresh, now),
    urgency: urgency(fresh, now),
  };
}

export function serializeFailedBatch(batch: FailedBatch) {
  return {
    batch_id: batch.batchId,
    species: batch.species,
    grade: batch.grade,
    kg: batch.kg,
    unallocated_kg: batch.unallocatedKg,
    reason: batch.reason,
  };
}
