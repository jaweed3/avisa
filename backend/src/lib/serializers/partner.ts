import type { DemandBoardRow } from "../../modules/demand/service";
import type {
  PartnerInviteListRow,
  PartnerInviteResult,
  PublicInviteView,
} from "../../modules/partners/invites";
import type { Partner, PartnerDemand } from "../../shared/schemas";
import { iso } from "./iso";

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

export function serializeInvite(invite: PartnerInviteResult["invite"]) {
  return {
    id: invite.id,
    token: invite.token,
    url: invite.url,
    expires_at: iso(invite.expiresAt),
    status: invite.status,
  };
}

export function serializePartnerInviteRow(row: PartnerInviteListRow) {
  return {
    id: row.id,
    partner_id: row.partnerId,
    partner_name: row.partnerName,
    url: row.url,
    status: row.status,
    expires_at: iso(row.expiresAt),
    used_at: iso(row.usedAt),
  };
}

export function serializePublicInvite(view: PublicInviteView) {
  return {
    status: view.status,
    partner_name: view.partnerName,
    expires_at: iso(view.expiresAt),
    email_hint: view.emailHint,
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
