import type { AllocationLineDraft } from "../../modules/allocation/allocate";
import type {
  AllocationApproval,
  AllocationDetail,
  AllocationLineDetail,
  AllocationPlan,
} from "../../modules/allocation/service";
import type { ExpiredOfferResult } from "../../modules/offers/redistribute";
import type { RedistributedOffer } from "../../modules/offers/outcome";
import { iso } from "./iso";
import { serializeOffer } from "./offer";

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
