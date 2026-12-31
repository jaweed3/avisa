import type { AgentRunRecord, AgentTraceRecord } from "../db/repo/agent";
import type { BatchRecord, DealRecord, OfferRecord } from "../db/repo/mappers";
import type { NewBatchRow } from "../db/repo/batches";
import { remainingMinutes, urgency } from "../modules/allocation/freshness";
import type { AllocationLineDraft } from "../modules/allocation/allocate";
import type {
  AllocationApproval,
  AllocationDetail,
  AllocationLineDetail,
  AllocationPlan,
  SupplyItem,
} from "../modules/allocation/service";
import type { DealPaymentStatus } from "../modules/deals/aging";
import type { CancelledDeal, SettledDeal } from "../modules/deals/service";
import type { DemandBoardRow } from "../modules/demand/service";
import type { RedistributedOffer } from "../modules/offers/outcome";
import type { FailedBatch } from "../modules/reporting/service";
import type { ExpiredOfferResult } from "../modules/offers/redistribute";
import type { Partner, PartnerDemand } from "../shared/schemas";

const iso = (d: Date | string | null | undefined): string | null => {
  if (!d) return null;
  return d instanceof Date ? d.toISOString() : d;
};

export function serializePartner(p: Partner) {
  return {
    id: p.id,
    name: p.name,
    kind: p.kind,
    capacity_kg: p.capacityKg,
    grades: p.grades,
    base_price: p.basePrice,
    yesterday_price: p.yesterdayPrice,
    tengkulak_price: p.tengkulakPrice,
  };
}

export function serializePartnerSelf(p: Partner, phone: string | null) {
  return {
    ...serializePartner(p),
    phone,
  };
}

export function serializeDemand(d: PartnerDemand) {
  return {
    id: d.id,
    partner_id: d.partnerId,
    species: d.species,
    grade: d.grade,
    kg_per_day: d.kgPerDay,
    max_price_per_kg: d.maxPricePerKg,
    active: d.active,
  };
}

export function serializeDemandBoardRow(row: DemandBoardRow) {
  return {
    demand: serializeDemand(row.demand),
    partner_name: row.partnerName,
    capacity_free_kg: row.capacityFreeKg,
    remaining_demand_kg: row.remainingDemandKg,
  };
}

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

export function serializeAllocationLineDraft(line: AllocationLineDraft) {
  return {
    batch_id: line.batchId,
    partner_id: line.partnerId,
    partner_name: line.partnerName,
    kg: line.kg,
    price_per_kg: line.pricePerKg,
    yesterday_price: line.yesterdayPrice,
    tengkulak_price: line.tengkulakPrice,
    reason: line.reason,
  };
}

export function serializeAllocationPlan(plan: AllocationPlan) {
  return {
    id: plan.id,
    status: plan.status,
    items: plan.items.map(serializeAllocationLineDraft),
  };
}

export function serializeAllocationLineDetail(line: AllocationLineDetail) {
  return {
    id: line.id,
    allocation_id: line.allocationId,
    batch_id: line.batchId,
    partner_id: line.partnerId,
    partner_name: line.partnerName,
    species: line.species,
    grade: line.grade,
    batch_kg: line.batchKg,
    kg: line.kg,
    price_per_kg: line.pricePerKg,
    yesterday_price: line.yesterdayPrice,
    tengkulak_price: line.tengkulakPrice,
    reason: line.reason,
  };
}

export function serializeAllocationDetail(allocation: AllocationDetail) {
  return {
    id: allocation.id,
    status: allocation.status,
    created_at: iso(allocation.createdAt),
    approved_at: iso(allocation.approvedAt),
    items: allocation.items.map(serializeAllocationLineDetail),
  };
}

export function serializeOffer(offer: OfferRecord, batch?: BatchRecord | null) {
  return {
    id: offer.id,
    allocation_id: offer.allocationId,
    batch_id: offer.batchId,
    partner_id: offer.partnerId,
    kg: offer.kg,
    price_per_kg: offer.pricePerKg,
    negotiated_price_per_kg: offer.negotiatedPricePerKg,
    negotiated_kg: offer.negotiatedKg,
    redistributed_offer_id: offer.redistributedOfferId ?? null,
    status: offer.status,
    deadline_at: iso(offer.deadlineAt),
    created_at: iso(offer.createdAt),
    ...(batch
      ? {
          species: batch.species,
          grade: batch.grade,
          ice: batch.ice,
          photos: Array.isArray(batch.photos) ? batch.photos : [],
          origin_label: batch.originLabel ?? null,
          condition_note: batch.conditionNote ?? null,
        }
      : {}),
  };
}

export function serializeAllocationApproval(approval: AllocationApproval) {
  return {
    allocation: {
      id: approval.id,
      status: approval.status,
      approved_at: new Date().toISOString(),
    },
    offers: approval.offers.map((offer) => serializeOffer(offer)),
  };
}

export function serializeRedistributedOffer(offer: RedistributedOffer | null) {
  if (!offer) return null;
  return {
    id: offer.id,
    allocation_id: offer.allocationId,
    batch_id: offer.batchId,
    partner_id: offer.partnerId,
    partner_name: offer.partnerName,
    kg: offer.kg,
    price_per_kg: offer.pricePerKg,
    status: offer.status,
    deadline_at: iso(offer.deadlineAt),
  };
}

export function serializeExpiredResult(result: ExpiredOfferResult) {
  return {
    expired_offer_id: result.expired,
    redistributed: serializeRedistributedOffer(result.redistributed),
  };
}

/** Turunan piutang yang dihitung service; kalau tidak ada, diturunkan dari baris deal. */
interface DealDerived {
  outstanding?: number;
  paymentStatus?: DealPaymentStatus;
  overdueDays?: number;
}

export function serializeDeal(
  deal: (DealRecord | Omit<DealRecord, "createdAt" | "actualKg">) & DealDerived,
  batch?: BatchRecord | null,
) {
  const photos = batch && Array.isArray(batch.photos) ? batch.photos : [];
  const outstanding = deal.outstanding ?? Math.max(0, deal.receivable - deal.paidAmount);
  const paymentStatus: DealPaymentStatus =
    deal.paymentStatus ??
    (deal.status === "cancelled" ? "cancelled" : outstanding <= 0 ? "paid" : "outstanding");
  return {
    id: deal.id,
    offer_id: deal.offerId,
    batch_id: deal.batchId,
    partner_id: deal.partnerId,
    kg: deal.kg,
    actual_kg: "actualKg" in deal ? deal.actualKg : null,
    price_per_kg: deal.pricePerKg,
    receivable: deal.receivable,
    paid_amount: deal.paidAmount,
    ticket_code: deal.ticketCode ?? null,
    pickup_location: deal.pickupLocation ?? null,
    pickup_deadline_at: iso(deal.pickupDeadlineAt),
    outstanding,
    payment_status: paymentStatus,
    overdue_days: deal.overdueDays ?? 0,
    status: deal.status,
    created_at: "createdAt" in deal ? iso(deal.createdAt) : new Date().toISOString(),
    ...(batch
      ? {
          species: batch.species,
          grade: batch.grade,
          photo_url: photos[0] ?? null,
        }
      : {}),
  };
}

export function serializeSettledDeal(deal: SettledDeal) {
  return {
    ...serializeDeal(deal),
    outstanding: deal.outstanding,
  };
}

export function serializeCancelledDeal(deal: CancelledDeal) {
  return {
    ...serializeDeal(deal),
    outstanding: deal.outstanding,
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

export function serializeAgentRun(run: AgentRunRecord) {
  return {
    id: run.id,
    goal: run.goal,
    tasks: run.tasks ?? [],
    status: run.status,
    actor_role: run.actorRole ?? null,
    actor_id: run.actorId ?? null,
    usage: run.usage ?? null,
    created_at: iso(run.createdAt),
    finished_at: iso(run.finishedAt),
  };
}

export function serializeAgentTrace(row: AgentTraceRecord) {
  return {
    id: row.id,
    run_id: row.runId,
    allocation_id: row.allocationId,
    step: row.step,
    tool: row.tool,
    kind: row.kind,
    error_code: row.errorCode,
    thinking: row.thinking,
    input: row.input,
    output: row.output,
    created_at: iso(row.createdAt),
  };
}
