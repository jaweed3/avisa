import {
  gradeSchema,
  iceSchema,
  partnerKindSchema,
  type Grade,
  type Ice,
  type Partner,
} from "../../../shared/schemas";
import {
  allocationStatusSchema,
  batchStatusSchema,
  dealStatusSchema,
  offerStatusSchema,
  type AllocationStatus,
  type BatchStatus,
  type DealStatus,
  type OfferStatus,
} from "../../../shared/status";
import { allocationLines, allocations, batches, deals, offers, partners } from "../schema";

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
