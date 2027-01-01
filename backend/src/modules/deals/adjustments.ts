import { createHash } from "node:crypto";
import { sumCommittedKgByBatch } from "../../db/repo/allocations";
import { findBatch, findBatchesByIds } from "../../db/repo/batches";
import { getDb } from "../../db/client";
import { findDeal, findDeals } from "../../db/repo/deals";
import { logEvent } from "../../db/repo/events";
import type { DealRecord } from "../../db/repo/mappers";
import { findOffers } from "../../db/repo/offers";
import { findPartner, findPartners } from "../../db/repo/partners";
import { findActiveWaitlistForPartner } from "../../db/repo/requests";
import { findPelelangUserId, upsertDealDecisionPending } from "../../db/repo/wa";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import type { AuditContext } from "../../shared/agent";
import { ConflictError, ForbiddenError, ValidationError } from "../../shared/errors";
import { PENDING_ACTION_TTL_MINUTES } from "../../shared/limits";
import { enqueueNotification } from "../notifications/service";
import { formatKg, formatRupiah } from "../offers/messages";
import { cancelDeal, recordPartnerPayment, settleDeal } from "./lifecycle";
import { dealCancelRejectedPartnerMessage } from "./messages";
import { listReceivables } from "./receivables";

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

const EPSILON = 1e-9;

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function speciesMatches(wanted: string | undefined, actual: string): boolean {
  if (!wanted) return true;
  const a = normalize(wanted);
  const b = normalize(actual);
  return a === b || b.includes(a) || a.includes(b);
}

async function partnerByName(name: string) {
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

async function dealCandidates(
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

async function resolveDeal(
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

function isResult(value: DealCandidate | DealAdjustmentResult): value is DealAdjustmentResult {
  return "status" in value;
}

async function pelelangActorId(actor: DealAdjustmentActor): Promise<string> {
  if (actor.role === "pelelang") return actor.userId;
  return (await findPelelangUserId(getDb())) ?? "wa-pelelang";
}

async function createPending(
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

async function requestWeigh(
  actor: DealAdjustmentActor,
  input: DealAdjustmentInput,
  now: Date,
): Promise<DealAdjustmentResult> {
  const actualKg = input.actual_kg;
  if (!Number.isFinite(actualKg) || actualKg === undefined || actualKg <= 0) {
    throw new ValidationError(
      "Kilo timbang harus lebih dari nol. Kalau tidak jadi ambil, pakai jalur batal ya.",
      "VALIDATION_ERROR",
    );
  }
  const resolved = await resolveDeal(actor, input, ["locked", "settled"]);
  if (isResult(resolved)) return resolved;
  const { deal, species, grade, partnerName } = resolved;
  const oldKg = deal.actualKg ?? deal.kg;
  const receivable = Math.round(actualKg * deal.pricePerKg);
  if (deal.status === "settled" && Math.abs(oldKg - actualKg) <= EPSILON) {
    return {
      status: "clarify",
      message: `Siap Pak/Bu, timbangan ${species} grade ${grade} memang sudah tercatat ${formatKg(actualKg)}, subtotalnya *${formatRupiah(deal.receivable)}*. Tidak ada yang saya ubah lagi.`,
    };
  }
  if (deal.status === "settled" && deal.receivable - deal.paidAmount <= 0) {
    throw new ConflictError(
      "Transaksi sudah lunas, timbangannya tidak saya koreksi diam-diam. Perlu keputusan pelelang tersendiri.",
      "DEAL_ALREADY_SETTLED",
    );
  }
  if (deal.paidAmount > receivable) {
    throw new ValidationError(
      "Pembayaran yang sudah masuk melebihi subtotal koreksi. Perlu keputusan pelelang soal selisihnya.",
      "VALIDATION_ERROR",
    );
  }
  const batch = await findBatch(getDb(), deal.batchId);
  if (!batch) throw new ValidationError("Batch transaksi tidak ditemukan.", "VALIDATION_ERROR");
  const committed = (await sumCommittedKgByBatch(getDb(), [deal.batchId])).get(deal.batchId) ?? 0;
  const available = batch.kg - Math.max(0, committed - oldKg);
  if (actualKg > available + EPSILON) {
    throw new ValidationError(
      `Kilo timbang melebihi stok batch yang tersedia untuk transaksi ini (${formatKg(available)}).`,
      "VALIDATION_ERROR",
    );
  }
  const reliability =
    actor.role === "mitra"
      ? (await listReceivables({ role: "pelelang", partnerId: null }, partnerName, now)).reliability
          ?.message
      : undefined;
  const summary = `Koreksi timbang ${partnerName}: ${species} grade ${grade} dari ${formatKg(oldKg)} menjadi ${formatKg(actualKg)}, subtotal ${formatRupiah(receivable)}`;
  const payload = {
    deal_id: deal.id,
    partner_id: deal.partnerId,
    partner_name: partnerName,
    species,
    grade,
    old_kg: oldKg,
    actual_kg: actualKg,
    price_per_kg: deal.pricePerKg,
    receivable,
    reporter_role: actor.role,
  };
  await createPending(
    actor,
    "deal.weigh",
    payload,
    summary,
    `Untuk Bapak/Ibu pelelang: ${partnerName} melaporkan timbangan ${species} grade ${grade} ` +
      `sebenarnya *${formatKg(actualKg)}*, bukan ${formatKg(oldKg)}. ` +
      `Kalau dikoreksi, subtotalnya jadi *${formatRupiah(receivable)}* di ${formatRupiah(deal.pricePerKg)}/kg.` +
      `${reliability ? ` ${reliability}` : ""} Balas YA kalau Bapak/Ibu setujui koreksinya, atau TIDAK kalau belum bisa ya.`,
    now,
  );
  return {
    status: "pending",
    message:
      actor.role === "mitra"
        ? `Siap Pak/Bu, saya catat dulu ya: timbangan ${species} grade ${grade} yang semula ${formatKg(oldKg)} dilaporkan jadi *${formatKg(actualKg)}*, subtotalnya *${formatRupiah(receivable)}*. Saya tanyakan dulu ke pelelangnya, nanti saya kabari begitu ada keputusan.`
        : `Siap Pak/Bu, saya baca ulang ya: timbangan ${partnerName} untuk ${species} grade ${grade} dari ${formatKg(oldKg)} menjadi *${formatKg(actualKg)}*, subtotalnya *${formatRupiah(receivable)}*. Belum saya eksekusi. Balas YA kalau betul, atau TIDAK kalau belum jadi.`,
  };
}

async function cancelPreDeal(
  actor: DealAdjustmentActor,
  input: DealAdjustmentInput,
  now: Date,
  ctx?: AuditContext,
): Promise<DealAdjustmentResult | null> {
  if (actor.role !== "mitra" || !actor.partnerId || input.deal_id) return null;
  const db = getDb();
  const offers = (await findOffers(db, { partnerId: actor.partnerId })).filter(
    (offer) =>
      (offer.status === "sent" || offer.status === "negotiating") && offer.deadlineAt > now,
  );
  const batches = await findBatchesByIds(db, [...new Set(offers.map((offer) => offer.batchId))]);
  const batchById = new Map(batches.map((batch) => [batch.id, batch]));
  const matchingOffers = offers.filter((offer) =>
    speciesMatches(input.species, batchById.get(offer.batchId)?.species ?? ""),
  );
  const waitlist = (await findActiveWaitlistForPartner(db, actor.partnerId, now)).filter((entry) =>
    speciesMatches(input.species, entry.species),
  );

  // Permintaan langsung yang belum deal tidak selalu punya antrean.
  const { cancelPartnerRequest } = await import("../requests/hold");
  const requestResult = await cancelPartnerRequest(actor.partnerId, input.species, now, ctx, {
    dryRun: true,
  });
  const kinds = [
    matchingOffers.length > 0 ? "offer" : null,
    requestResult ? "request" : null,
    waitlist.length > 0 ? "waitlist" : null,
  ].filter(Boolean);
  if (kinds.length > 1) {
    return {
      status: "clarify",
      message:
        "Pak/Bu, ada penawaran dan permintaan yang sama-sama aktif. Yang mau dibatalkan yang mana, penawarannya atau permintaan/antreannya?",
    };
  }
  if (matchingOffers.length > 1) {
    return {
      status: "clarify",
      message:
        "Pak/Bu, ada beberapa penawaran aktif yang cocok. Sebutkan ikan dan kilonya ya supaya tidak salah batal.",
    };
  }
  if (matchingOffers[0]) {
    const offer = matchingOffers[0];
    const batch = batchById.get(offer.batchId);
    const { respondOffer } = await import("../offers/respond");
    await respondOffer(offer.id, { action: "reject" }, actor.partnerId, ctx);
    return {
      status: "cancelled",
      message: `Baik Pak/Bu, penawaran ${batch?.species ?? input.species ?? "ikan"} grade ${batch?.grade ?? "-"} ${formatKg(offer.kg)} sudah saya batalkan. Jatahnya saya carikan ke antrean atau mitra berikutnya ya.`,
    };
  }
  if (requestResult) {
    const cancelled = await cancelPartnerRequest(actor.partnerId, input.species, now, ctx);
    if (cancelled) {
      const { matchPartnerWaitlist } = await import("../requests/waitlist");
      await matchPartnerWaitlist(now, {}, ctx);
      return { status: "cancelled", message: cancelled.message };
    }
  }
  if (waitlist.length > 0) {
    const { cancelPartnerWaitlist } = await import("../requests/waitlist");
    const result = await cancelPartnerWaitlist(actor.partnerId, input.species, now, ctx);
    return { status: "cancelled", message: result.message };
  }
  return null;
}

async function requestCancel(
  actor: DealAdjustmentActor,
  input: DealAdjustmentInput,
  now: Date,
  ctx?: AuditContext,
): Promise<DealAdjustmentResult> {
  const dealCandidatesForCancel = await dealCandidates(actor, input, [
    "locked",
    "settled",
    "cancelled",
  ]);
  if (actor.role === "mitra" && !input.deal_id && dealCandidatesForCancel.length === 0) {
    const preDeal = await cancelPreDeal(actor, input, now, ctx);
    if (preDeal) return preDeal;
  }
  const resolved = await resolveDeal(actor, input, ["locked", "settled", "cancelled"]);
  if (isResult(resolved)) {
    if (actor.role === "mitra") {
      const preDeal = await cancelPreDeal(actor, input, now, ctx);
      if (preDeal) return preDeal;
    }
    return resolved;
  }
  const { deal, species, grade, partnerName } = resolved;
  if (deal.status === "cancelled") {
    return {
      status: "already_cancelled",
      message: `Siap Pak/Bu, transaksi ${species} grade ${grade} ${formatKg(deal.actualKg ?? deal.kg)} memang sudah batal, tidak saya batalkan dua kali.`,
    };
  }
  if (deal.status === "settled") {
    throw new ConflictError(
      "Transaksi yang sudah selesai timbang tidak bisa dibatalkan begitu saja. Koreksi kilo atau pembayaran perlu keputusan pelelang tersendiri.",
      "DEAL_ALREADY_SETTLED",
    );
  }
  const reliability =
    actor.role === "mitra"
      ? (await listReceivables({ role: "pelelang", partnerId: null }, partnerName, now)).reliability
          ?.message
      : undefined;
  const summary = `Batalkan transaksi ${partnerName}: ${species} grade ${grade} ${formatKg(deal.kg)}, piutang ${formatRupiah(deal.receivable)}`;
  const payload = {
    deal_id: deal.id,
    partner_id: deal.partnerId,
    partner_name: partnerName,
    species,
    grade,
    kg: deal.kg,
    price_per_kg: deal.pricePerKg,
    receivable: deal.receivable,
    paid_amount: deal.paidAmount,
    reporter_role: actor.role,
    ...(input.reason ? { reason: input.reason } : {}),
  };
  await createPending(
    actor,
    "deal.cancel.request",
    payload,
    summary,
    `Untuk Bapak/Ibu pelelang: ${partnerName} meminta batal ${species} grade ${grade} ` +
      `${formatKg(deal.kg)} di ${formatRupiah(deal.pricePerKg)}/kg, piutangnya ${formatRupiah(deal.receivable)}` +
      `${deal.paidAmount > 0 ? ` dan sudah dibayar ${formatRupiah(deal.paidAmount)}` : ""}.` +
      `${input.reason ? ` Alasannya: ${input.reason}.` : ""}${reliability ? ` ${reliability}` : ""} ` +
      "Balas YA kalau Bapak/Ibu setujui pembatalannya, atau TIDAK kalau transaksinya tetap berlaku ya.",
    now,
  );
  return {
    status: "pending",
    message:
      actor.role === "mitra"
        ? `Siap Pak/Bu, permintaan batal ${species} grade ${grade} ${formatKg(deal.kg)} saya teruskan dulu ke pelelangnya ya. Transaksinya belum batal sebelum ada keputusan, nanti saya kabari.`
        : `Siap Pak/Bu, saya baca ulang ya: batalkan transaksi ${partnerName} ${species} grade ${grade} ${formatKg(deal.kg)}, piutang ${formatRupiah(deal.receivable)} dinolkan dan stoknya dilepas. Belum saya eksekusi. Balas YA kalau betul, atau TIDAK kalau belum jadi.`,
  };
}

async function requestPay(
  actor: DealAdjustmentActor,
  input: DealAdjustmentInput,
  now: Date,
): Promise<DealAdjustmentResult> {
  if (actor.role !== "pelelang") {
    throw new ForbiddenError("Pembayaran hanya dicatat pelelang.", "FORBIDDEN_ROLE");
  }
  const amount = input.amount;
  if (
    !Number.isFinite(amount) ||
    amount === undefined ||
    amount <= 0 ||
    !Number.isInteger(amount)
  ) {
    throw new ValidationError(
      "Nominal pembayaran harus rupiah penuh lebih dari nol.",
      "VALIDATION_ERROR",
    );
  }
  let partnerId: string | undefined;
  let partnerName = input.partner_name;
  let dealId: string | undefined;
  let species = input.species;
  if (input.deal_id || input.species) {
    const resolved = await resolveDeal(actor, input, ["locked", "settled"]);
    if (isResult(resolved)) return resolved;
    partnerId = resolved.deal.partnerId;
    partnerName = resolved.partnerName;
    dealId = resolved.deal.id;
    species = resolved.species;
  } else if (input.partner_name) {
    const partner = await partnerByName(input.partner_name);
    partnerId = partner.id;
    partnerName = partner.name;
  }
  if (!partnerId || !partnerName) {
    return {
      status: "clarify",
      message: "Pak/Bu, pembayaran ini untuk mitra siapa? Sebutkan nama mitranya ya.",
    };
  }
  const deals = (await findDeals(getDb(), partnerId))
    .filter((deal) => deal.status === "locked" || deal.status === "settled")
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  const open = deals.filter((deal) => deal.receivable - deal.paidAmount > 0);
  const targets = dealId ? open.filter((deal) => deal.id === dealId) : open;
  const available = targets.reduce((sum, deal) => sum + deal.receivable - deal.paidAmount, 0);
  if (available <= 0) {
    throw new ConflictError(
      `${partnerName} tidak punya sisa utang pada transaksi itu.`,
      "INVALID_STATE_TRANSITION",
    );
  }
  if (amount > available) {
    throw new ValidationError(
      `Pembayaran melebihi sisa utang yang bisa dialokasikan. Sisa utangnya ${formatRupiah(available)}.`,
      "VALIDATION_ERROR",
    );
  }
  let remaining = amount;
  const allocations: Array<{ deal_id: string; amount: number }> = [];
  for (const deal of targets) {
    if (remaining <= 0) break;
    const applied = Math.min(remaining, deal.receivable - deal.paidAmount);
    allocations.push({ deal_id: deal.id, amount: applied });
    remaining -= applied;
  }
  const payload = {
    ...(dealId ? { deal_id: dealId } : {}),
    partner_id: partnerId,
    partner_name: partnerName,
    ...(species ? { species } : {}),
    amount,
    allocations,
  };
  const summary = `Catat pembayaran ${partnerName} ${formatRupiah(amount)}${dealId ? ` untuk ${species}` : " ke utang tertua"}`;
  await createPending(actor, "deal.pay", payload, summary, "", now);
  return {
    status: "pending",
    message:
      `Siap Pak/Bu, saya baca ulang ya: catat pembayaran ${partnerName} *${formatRupiah(amount)}*` +
      `${dealId ? ` untuk transaksi ${species}` : " dialokasikan ke utang tertua yang belum lunas"}. ` +
      `Sisa utangnya sesudah itu *${formatRupiah(available - amount + (open.reduce((sum, deal) => sum + deal.receivable - deal.paidAmount, 0) - available))}*. ` +
      "Belum saya eksekusi. Balas YA kalau betul, atau TIDAK kalau belum jadi.",
  };
}

export async function requestDealAdjustment(
  actor: DealAdjustmentActor,
  input: DealAdjustmentInput,
  now: Date = new Date(),
  ctx?: AuditContext,
): Promise<DealAdjustmentResult> {
  if (input.action === "weigh") return requestWeigh(actor, input, now);
  if (input.action === "cancel") return requestCancel(actor, input, now, ctx);
  return requestPay(actor, input, now);
}

async function matchReleasedStock(now: Date, ctx?: AuditContext): Promise<void> {
  const { matchPartnerWaitlist } = await import("../requests/waitlist");
  await matchPartnerWaitlist(now, {}, ctx);
}

export async function decideWeighCorrection(
  payload: Record<string, unknown>,
  decision: "accept" | "reject",
  now: Date,
  ctx?: AuditContext,
): Promise<string> {
  const dealId = String(payload.deal_id);
  const partnerId = String(payload.partner_id);
  const partnerName = String(payload.partner_name);
  const species = String(payload.species);
  const grade = String(payload.grade);
  const oldKg = Number(payload.old_kg);
  const actualKg = Number(payload.actual_kg);
  if (decision === "reject") {
    const deal = await findDeal(getDb(), dealId);
    if (deal && deal.status !== "cancelled") {
      await getDb().transaction(async (tx) => {
        await logEvent(tx, "deal.weigh_rejected", dealId, { oldKg, actualKg }, ctx);
        await enqueueNotification(tx, {
          partnerId,
          text:
            `Maaf Pak/Bu, koreksi timbangan ${species} grade ${grade} dari ${formatKg(oldKg)} ` +
            `menjadi ${formatKg(actualKg)} belum bisa disetujui pelelang, jadi catatan transaksinya ` +
            "tetap memakai angka semula ya. Kalau ada bukti timbangan lain, kabari saya lagi.",
          dedupeKey: `deal-weigh-reject:${dealId}:${actualKg}`,
        });
      });
    }
    return `Baik Pak/Bu, koreksi timbangan ${partnerName} tidak jadi dijalankan. Mitranya sudah saya kabari dengan sopan.`;
  }
  const deal = await settleDeal(dealId, actualKg, 0, ctx, { notifyPelelang: false });
  if (deal.releasedKg > EPSILON) await matchReleasedStock(now, ctx);
  return (
    `Siap Pak/Bu, timbangan ${partnerName} untuk ${species} grade ${grade} saya koreksi dari ` +
    `${formatKg(oldKg)} menjadi ${formatKg(deal.actualKg)}. Subtotalnya *${formatRupiah(deal.receivable)}*, ` +
    `sisa piutangnya *${formatRupiah(deal.outstanding)}*. Mitranya sudah saya kabari juga.`
  );
}

export async function decideCancelRequest(
  payload: Record<string, unknown>,
  decision: "accept" | "reject",
  now: Date,
  ctx?: AuditContext,
): Promise<string> {
  const dealId = String(payload.deal_id);
  const partnerId = String(payload.partner_id);
  const partnerName = String(payload.partner_name);
  const species = String(payload.species);
  const grade = String(payload.grade);
  const kg = Number(payload.kg);
  if (decision === "reject") {
    const deal = await findDeal(getDb(), dealId);
    if (deal && deal.status === "locked") {
      await getDb().transaction(async (tx) => {
        await logEvent(tx, "deal.cancel_rejected", dealId, {}, ctx);
        await enqueueNotification(tx, {
          partnerId,
          text: dealCancelRejectedPartnerMessage({ species, grade, kg }),
          dedupeKey: `deal-cancel-reject:${dealId}`,
        });
      });
    }
    return `Baik Pak/Bu, pembatalan ${partnerName} tidak jadi disetujui, transaksinya tetap berlaku. Mitranya sudah saya kabari dengan sopan.`;
  }
  const cancelled = await cancelDeal(
    dealId,
    typeof payload.reason === "string" ? payload.reason : undefined,
    ctx,
    { notifyPelelang: false },
  );
  if (!cancelled.alreadyApplied && cancelled.releasedKg > EPSILON) {
    await matchReleasedStock(now, ctx);
  }
  return (
    `Siap Pak/Bu, transaksi ${partnerName} ${species} grade ${grade} ${formatKg(kg)} sudah dibatalkan, ` +
    `piutangnya dinolkan${cancelled.refundDue > 0 ? ` dan pembayaran ${formatRupiah(cancelled.refundDue)} tercatat untuk dikembalikan` : ""}. ` +
    "Stoknya saya carikan ke antrean berikutnya dan mitranya sudah saya kabari."
  );
}

export async function executePaymentPending(
  payload: Record<string, unknown>,
  ctx?: AuditContext,
): Promise<string> {
  const partnerId =
    typeof payload.partner_id === "string"
      ? payload.partner_id
      : (await findDeal(getDb(), String(payload.deal_id)))?.partnerId;
  if (!partnerId)
    throw new ValidationError("Transaksi pembayaran tidak ditemukan.", "VALIDATION_ERROR");
  const partner = await findPartner(getDb(), partnerId);
  const result = await recordPartnerPayment(
    {
      partnerId,
      amount: Number(payload.amount),
      ...(typeof payload.deal_id === "string" ? { dealId: payload.deal_id } : {}),
    },
    ctx,
  );
  return (
    `Siap Pak/Bu, pembayaran ${partner?.name ?? payload.partner_name ?? "mitra"} ` +
    `*${formatRupiah(result.amount)}* sudah saya catat. Sisa piutangnya *${formatRupiah(result.totalOutstanding)}*. ` +
    "Mitranya sudah saya kabari juga."
  );
}
