import type { DemandBoardRow } from "../../modules/demand/service";
import type { Partner, PartnerDemand } from "../../shared/schemas";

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
