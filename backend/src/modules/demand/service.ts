import { getDb } from "../../db/client";
import { findDemands, saveDemand } from "../../db/repo/demands";
import type { BatchRecord } from "../../db/repo/mappers";
import { findPartner, findPartners } from "../../db/repo/partners";
import type { Executor } from "../../db/types";
import { NotFoundError } from "../../shared/errors";
import type { DemandInput, Partner, PartnerDemand } from "../../shared/schemas";
import { usedPartnerCapacity } from "../partners/capacity";
import { canServe, demandWindowFor, offerPriceFor, type SupplyBatch } from "./demand";

/** Kandidat alokasi: mitra + sisa kg yang boleh diisi + harga yang akan ditawarkan. */
export interface DemandCandidate {
  partner: Partner;
  freeKg: number;
  offerPricePerKg: number;
}

export interface BuildCandidatesOptions {
  /** Pemakaian kapasitas hari ini per mitra (draft + offer aktif + deal). */
  usedCapacity: Map<string, number>;
  excludePartnerIds?: Set<string>;
  /** Batch terikat utang/langganan: kandidat dikunci ke mitra ini saja. */
  boundPartnerId?: string | null;
}

export function supplyBatchOf(batch: BatchRecord): SupplyBatch {
  return {
    id: batch.id,
    species: batch.species,
    kg: batch.kg,
    grade: batch.grade,
    askPricePerKg: batch.askPricePerKg,
  };
}

/**
 * Terjemahkan supply + kebutuhan mitra + kapasitas harian jadi kandidat alokasi.
 * Sisa kg tiap kandidat = min(sisa kapasitas hari ini, kg/hari kebutuhan).
 */
export async function buildCandidates(
  exec: Executor,
  batch: SupplyBatch,
  options: BuildCandidatesOptions,
): Promise<DemandCandidate[]> {
  const partnerList = await findPartners(exec);
  // Semua baris demand, bukan hanya aktif: mitra yang demand-nya dimatikan
  // harus terdeteksi punya baris nonaktif, bukan dianggap belum pernah set demand.
  const demands = await findDemands(exec);
  const candidates: DemandCandidate[] = [];
  for (const partner of partnerList) {
    if (options.excludePartnerIds?.has(partner.id)) continue;
    if (options.boundPartnerId && partner.id !== options.boundPartnerId) continue;
    const window = demandWindowFor(partner, batch, demands);
    if (!canServe(partner, batch, window)) continue;
    const capacityFree = partner.capacityKg - (options.usedCapacity.get(partner.id) ?? 0);
    const freeKg = Math.min(capacityFree, window.kgPerDay);
    if (freeKg <= 0) continue;
    candidates.push({
      partner,
      freeKg,
      offerPricePerKg: offerPriceFor(partner, batch),
    });
  }
  return candidates;
}

export async function listDemands(): Promise<PartnerDemand[]> {
  return findDemands(getDb());
}

export interface DemandBoardRow {
  demand: PartnerDemand;
  partnerName: string;
  capacityFreeKg: number;
  remainingDemandKg: number;
}

/** Kebutuhan semua mitra + sisa yang masih bisa dipenuhi hari ini. */
export async function listDemandBoard(now = new Date()): Promise<DemandBoardRow[]> {
  const db = getDb();
  const [demands, partnerList, used] = await Promise.all([
    findDemands(db),
    findPartners(db),
    usedPartnerCapacity(db, { now }),
  ]);
  return demands.map((demand) => {
    const partner = partnerList.find((p) => p.id === demand.partnerId);
    const usedKg = used.get(demand.partnerId) ?? 0;
    const capacityFreeKg = Math.max(0, (partner?.capacityKg ?? 0) - usedKg);
    return {
      demand,
      partnerName: partner?.name ?? demand.partnerId,
      capacityFreeKg,
      remainingDemandKg: Math.max(0, Math.min(capacityFreeKg, demand.kgPerDay - usedKg)),
    };
  });
}

export async function savePartnerDemand(input: DemandInput): Promise<PartnerDemand> {
  const db = getDb();
  const partner = await findPartner(db, input.partnerId);
  if (!partner) throw new NotFoundError("Mitra tidak ditemukan.", "PARTNER_NOT_FOUND");
  return saveDemand(db, input);
}
