import { createHash } from "node:crypto";
import { findBatchesByIds } from "../../db/repo/batches";
import { getDb } from "../../db/client";
import { findDeal, findDeals } from "../../db/repo/deals";
import type { DealRecord } from "../../db/repo/mappers";
import { findPartners } from "../../db/repo/partners";
import { findPelelangUserId, upsertDealDecisionPending } from "../../db/repo/wa";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import { ForbiddenError, ValidationError } from "../../shared/errors";
import { PENDING_ACTION_TTL_MINUTES } from "../../shared/limits";
import { enqueueNotification } from "../notifications/service";
import { formatKg, formatRupiah } from "../offers/messages";

export interface DealAdjustmentActor {
  role: "pelelang" | "mitra";
  userId: string;
  partnerId: string | null;
}

export interface DealAdjustmentInput {
  action: "weigh" | "cancel" | "pay";
  deal_id?: string;
  species?: string;
  actual_kg?: number;
  amount?: number;
  partner_name?: string;
  reason?: string;
}

export interface DealAdjustmentResult {
  status: "pending" | "cancelled" | "already_cancelled" | "clarify";
  message: string;
}

export const EPSILON = 1e-9;

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function speciesMatches(wanted: string | undefined, actual: string): boolean {
  if (!wanted) return true;
  const a = normalize(wanted);
  const b = normalize(actual);
  return a === b || b.includes(a) || a.includes(b);
}

export async function partnerByName(name: string) {
  const partners = await findPartners(getDb());
  const wanted = normalize(name);
  const matches = partners.filter((partner) => {
    const candidate = normalize(partner.name);
    return candidate === wanted || candidate.includes(wanted) || wanted.includes(candidate);
  });
  if (matches.length !== 1) {
    throw new ValidationError(
      matches.length === 0
        ? "Mitra dengan nama itu tidak ditemukan. Sebutkan nama mitranya lebih lengkap ya."
        : "Nama mitra itu cocok ke beberapa mitra. Sebutkan nama lengkapnya ya.",
      "VALIDATION_ERROR",
    );
  }
  return matches[0]!;
}

async function scopedPartnerId(
  actor: DealAdjustmentActor,
  input: DealAdjustmentInput,
): Promise<string | undefined> {
  if (actor.role === "mitra") {
    if (!actor.partnerId)
      throw new ForbiddenError("Akun mitra belum terhubung.", "PARTNER_NOT_LINKED");
    return actor.partnerId;
  }
  if (input.partner_name) return (await partnerByName(input.partner_name)).id;
  return undefined;
}

interface DealCandidate {
  deal: DealRecord;
  species: string;
  grade: string;
  partnerName: string;
}

export async function dealCandidates(
  actor: DealAdjustmentActor,
  input: DealAdjustmentInput,
  statuses: DealRecord["status"][],
): Promise<DealCandidate[]> {
  const db = getDb();
  const partnerId = await scopedPartnerId(actor, input);
  const deals = (await findDeals(db, partnerId)).filter((deal) => statuses.includes(deal.status));
  const batches = await findBatchesByIds(db, [...new Set(deals.map((deal) => deal.batchId))]);
  const batchById = new Map(batches.map((batch) => [batch.id, batch]));
  const partners = await findPartners(db);
  const partnerById = new Map(partners.map((partner) => [partner.id, partner.name]));
  return deals
    .filter((deal) => !input.deal_id || deal.id === input.deal_id)
    .map((deal) => ({
      deal,
      species: batchById.get(deal.batchId)?.species ?? "ikan",
      grade: batchById.get(deal.batchId)?.grade ?? "-",
      partnerName: partnerById.get(deal.partnerId) ?? "Mitra",
    }))
    .filter((candidate) => speciesMatches(input.species, candidate.species))
    .sort((a, b) => b.deal.createdAt.getTime() - a.deal.createdAt.getTime());
}

export async function resolveDeal(
  actor: DealAdjustmentActor,
  input: DealAdjustmentInput,
  statuses: DealRecord["status"][],
): Promise<DealCandidate | DealAdjustmentResult> {
  if (input.deal_id) {
    const deal = await findDeal(getDb(), input.deal_id);
    if (!deal) {
      return {
        status: "clarify",
        message:
          "Maaf Pak/Bu, transaksi yang dimaksud tidak ditemukan. Sebutkan ikan dan kilonya ya.",
      };
    }
    if (actor.role === "mitra" && deal.partnerId !== actor.partnerId) {
      throw new ForbiddenError(
        "Mitra hanya bisa mengubah transaksinya sendiri.",
        "FORBIDDEN_DEAL_OWNER",
      );
    }
  }
  const candidates = await dealCandidates(actor, input, statuses);
  if (candidates.length === 0) {
    return {
      status: "clarify",
      message: input.species
        ? `Maaf Pak/Bu, saya tidak menemukan transaksi ${input.species} yang masih bisa diubah. Sebutkan ikan dan kilo transaksinya ya.`
        : "Maaf Pak/Bu, saya belum tahu transaksi mana yang dimaksud. Sebutkan ikan dan kilonya ya.",
    };
  }
  if (candidates.length > 1 && !input.deal_id) {
    const lines = candidates
      .slice(0, 4)
      .map(
        (candidate, index) =>
          `${index + 1}. ${candidate.partnerName}, ${candidate.species} grade ${candidate.grade} ${formatKg(candidate.deal.actualKg ?? candidate.deal.kg)} di ${formatRupiah(candidate.deal.pricePerKg)}/kg.`,
      )
      .join("\n");
    return {
      status: "clarify",
      message: `Pak/Bu, ada beberapa transaksi yang cocok:\n${lines}\nYang mana yang dimaksud? Sebutkan ikan, kilo, dan nama mitranya ya.`,
    };
  }
  return candidates[0]!;
}

export function isResult(
  value: DealCandidate | DealAdjustmentResult,
): value is DealAdjustmentResult {
  return "status" in value;
}

async function pelelangActorId(actor: DealAdjustmentActor): Promise<string> {
  if (actor.role === "pelelang") return actor.userId;
  return (await findPelelangUserId(getDb())) ?? "wa-pelelang";
}

export async function createPending(
  actor: DealAdjustmentActor,
  kind: "deal.weigh" | "deal.cancel.request" | "deal.pay",
  payload: Record<string, unknown>,
  summary: string,
  pelelangMessage: string,
  now: Date,
): Promise<void> {
  const actorId = await pelelangActorId(actor);
  const expiresAt = new Date(now.getTime() + PENDING_ACTION_TTL_MINUTES * 60_000);
  await getDb().transaction(async (tx) => {
    const pendingId = await upsertDealDecisionPending(tx, {
      actorId,
      kind,
      payload,
      summary,
      expiresAt,
      now,
    });
    if (actor.role === "mitra") {
      await enqueueNotification(tx, {
        partnerId: PELELANG_ID,
        text: pelelangMessage,
        dedupeKey: `deal-decision:${pendingId}:${createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 16)}`,
      });
    }
  });
}
