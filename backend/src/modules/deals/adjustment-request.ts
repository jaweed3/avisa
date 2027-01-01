import { subtotalKg } from "../../shared/money";
import { sumCommittedKgByBatch } from "../../db/repo/allocations";
import { findBatch, findBatchesByIds } from "../../db/repo/batches";
import { getDb } from "../../db/client";
import { findDeals } from "../../db/repo/deals";
import { findOffers } from "../../db/repo/offers";
import { findActiveWaitlistForPartner } from "../../db/repo/requests";
import type { AuditContext } from "../../shared/agent";
import { ConflictError, ForbiddenError, ValidationError } from "../../shared/errors";
import { formatKg, formatRupiah } from "../offers/messages";
import { listReceivables } from "./receivables";
import {
  DealAdjustmentActor,
  DealAdjustmentInput,
  DealAdjustmentResult,
  EPSILON,
  speciesMatches,
  partnerByName,
  dealCandidates,
  resolveDeal,
  isResult,
  createPending,
} from "./adjustment-resolve";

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
  const receivable = subtotalKg(actualKg, deal.pricePerKg);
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
