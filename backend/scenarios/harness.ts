import { eq } from "drizzle-orm";
import { closeDb, getDb } from "../src/db/client";
import { findOutboxByDedupeKey } from "../src/db/repo/outbox";
import {
  agentTrace,
  allocationLines,
  batches,
  dayClosings,
  deals,
  events,
  offers,
  partnerDemands,
  partners,
} from "../src/db/schema";
import { SEED_PARTNERS } from "../src/db/seed";
import { PELELANG_ID } from "../src/infra/whatsapp/mode";
import {
  approveAllocation,
  approveStaleAllocations,
  autoDowngradeStaleBatches,
  confirmBatches,
  downgradeBatch,
  listSupply,
  planAllocation,
} from "../src/modules/allocation/service";
import {
  cancelDeal,
  listDeals,
  payDealOutstanding,
  releaseExpiredDealHolds,
  settleDeal,
} from "../src/modules/deals/service";
import { expireOffers, listOffers, respondOffer } from "../src/modules/offers/service";
import { closeDay, dailyReport, getDayReport } from "../src/modules/reporting/service";
import { ConflictError } from "../src/shared/errors";
import { runSchedulerTick } from "../src/workers/scheduler";
import { parseIntakeBatches, resetDemoData, runPhase } from "../scripts/demo-lib";

/**
 * Harness skenario agent: satu kasus = satu file di cases/, verdict dari
 * state DB (bukan teks model), fallback deterministik dilaporkan terpisah.
 * Backend yang diuji harus jalan dengan SCHEDULER=0 supaya tick berkala
 * tidak menyela di tengah run; kasus race memanggil tick manual.
 */
export interface ScenarioResult {
  ok: boolean;
  fallbacks: string[];
}

export type ScenarioTier = "baseline" | "worst" | "degraded" | "adversarial";

export interface ScenarioCase {
  name: string;
  /** baseline = cases/, sisanya seed khusus di seeds/<tier>/. */
  tier?: ScenarioTier;
  /** Guardrail yang sedang diuji kasus ini, buat laporan runner. */
  guardrail?: string;
  run: () => Promise<ScenarioResult>;
}

/**
 * Reset penuh antar trial: data demo plus profil mitra dan demand kembali
 * ke seed awal, karena kasus worst/degraded mengubah kapasitas dan demand.
 */
export async function resetScenarioData(): Promise<void> {
  await resetDemoData();
  for (const partner of SEED_PARTNERS) {
    await db
      .update(partners)
      .set({
        name: partner.name,
        kind: partner.kind,
        capacityKg: partner.capacityKg,
        grades: partner.grades,
        basePrice: partner.basePrice,
        yesterdayPrice: partner.yesterdayPrice,
        tengkulakPrice: partner.tengkulakPrice,
        phone: null,
      })
      .where(eq(partners.id, partner.id));
  }
  await db.update(partnerDemands).set({ active: true });
}

export const db = getDb();

export async function setupOffer(species: string, kg: number, grade: "A" | "B", partnerId: string) {
  const rows = await confirmBatches([{ species, kg, grade, ice: "aman" }]);
  const plan = await planAllocation(rows.map((r) => r.id));
  await approveAllocation(plan.id);
  const offer = (await listOffers()).find((o) => o.partnerId === partnerId);
  if (!offer) throw new Error(`Offer ${partnerId} tidak terbentuk.`);
  return offer;
}

export {
  agentTrace,
  allocationLines,
  approveAllocation,
  approveStaleAllocations,
  autoDowngradeStaleBatches,
  batches,
  cancelDeal,
  closeDay,
  closeDb,
  ConflictError,
  confirmBatches,
  dailyReport,
  dayClosings,
  deals,
  downgradeBatch,
  eq,
  events,
  expireOffers,
  findOutboxByDedupeKey,
  getDayReport,
  listDeals,
  listOffers,
  listSupply,
  offers,
  parseIntakeBatches,
  partnerDemands,
  partners,
  payDealOutstanding,
  PELELANG_ID,
  planAllocation,
  releaseExpiredDealHolds,
  resetDemoData,
  respondOffer,
  runPhase,
  runSchedulerTick,
  settleDeal,
};
