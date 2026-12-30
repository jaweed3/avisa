import {
  gradeSchema,
  iceSchema,
  partnerKindSchema,
  type Grade,
  type Ice,
  type Partner,
  type PartnerDemand,
} from "../../../shared/schemas";
import {
  allocationStatusSchema,
  batchStatusSchema,
  dealStatusSchema,
  inboundStatusSchema,
  offerStatusSchema,
  outboxStatusSchema,
  type AllocationStatus,
  type BatchStatus,
  type DealStatus,
  type InboundStatus,
  type OfferStatus,
  type OutboxStatus,
} from "../../../shared/status";
import {
  allocationLines,
  allocations,
  batches,
  deals,
  inboundMessages,
  offers,
  outbox,
  partnerDemands,
  partners,
} from "../schema";

/**
 * Bentuk baris yang keluar dari repo: kolom apa adanya, kecuali kolom enum yang
 * sudah dipersempit jadi tipe domain. Service tidak perlu cast status lagi.
 */
export type PartnerRecord = typeof partners.$inferSelect;
export type BatchRecord = Omit<typeof batches.$inferSelect, "grade" | "ice" | "status"> & {
  grade: Grade;
  ice: Ice;
  status: BatchStatus;
};
export type AllocationRecord = Omit<typeof allocations.$inferSelect, "status"> & {
  status: AllocationStatus;
};
export type AllocationLineRecord = typeof allocationLines.$inferSelect;
export type OfferRecord = Omit<typeof offers.$inferSelect, "status"> & { status: OfferStatus };
export type DealRecord = Omit<typeof deals.$inferSelect, "status"> & { status: DealStatus };
export type OutboxRecord = Omit<typeof outbox.$inferSelect, "status"> & { status: OutboxStatus };
export type InboundRecord = Omit<typeof inboundMessages.$inferSelect, "status"> & {
  status: InboundStatus;
};

export function toPartner(row: PartnerRecord): Partner {
  return {
    id: row.id,
    name: row.name,
    kind: partnerKindSchema.parse(row.kind),
    capacityKg: row.capacityKg,
    grades: row.grades.split("").map((g) => gradeSchema.parse(g)),
    basePrice: row.basePrice,
    yesterdayPrice: row.yesterdayPrice,
    tengkulakPrice: row.tengkulakPrice,
  };
}

export function toBatch(row: typeof batches.$inferSelect): BatchRecord {
  return {
    ...row,
    grade: gradeSchema.parse(row.grade),
    ice: iceSchema.parse(row.ice),
    status: batchStatusSchema.parse(row.status),
  };
}

export function toAllocation(row: typeof allocations.$inferSelect): AllocationRecord {
  return { ...row, status: allocationStatusSchema.parse(row.status) };
}

export function toOffer(row: typeof offers.$inferSelect): OfferRecord {
  return { ...row, status: offerStatusSchema.parse(row.status) };
}

export function toDeal(row: typeof deals.$inferSelect): DealRecord {
  return { ...row, status: dealStatusSchema.parse(row.status) };
}

export function toOutbox(row: typeof outbox.$inferSelect): OutboxRecord {
  return { ...row, status: outboxStatusSchema.parse(row.status) };
}

export function toInbound(row: typeof inboundMessages.$inferSelect): InboundRecord {
  return { ...row, status: inboundStatusSchema.parse(row.status) };
}

export function toDemand(row: typeof partnerDemands.$inferSelect): PartnerDemand {
  return {
    id: row.id,
    partnerId: row.partnerId,
    species: row.species,
    grade: gradeSchema.parse(row.grade),
    kgPerDay: row.kgPerDay,
    maxPricePerKg: row.maxPricePerKg,
    active: row.active,
  };
}
