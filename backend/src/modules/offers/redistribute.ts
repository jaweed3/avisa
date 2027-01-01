import { getDb } from "../../db/client";
import {
  findAllocationForUpdate,
  sumCommittedKgByBatch,
  syncAllocationCompletion,
} from "../../db/repo/allocations";
import { findBatch } from "../../db/repo/batches";
import { logEvent } from "../../db/repo/events";
import type { BatchRecord, OfferRecord } from "../../db/repo/mappers";
import type { AuditContext } from "../../shared/agent";
import {
  findExpirableOffers,
  findOfferForUpdate,
  findOffers,
  insertOffers,
  setOfferRedistributed,
  setOfferStatus,
  type NewOfferRow,
} from "../../db/repo/offers";
import { findPartner, lockPartnerRows } from "../../db/repo/partners";
import { cancelOfferDecidePendings } from "../../db/repo/wa";
import type { Executor } from "../../db/types";
import { enqueueNotification } from "../notifications/service";
import { ConflictError, NotFoundError, ValidationError } from "../../shared/errors";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import { assertPartnersWaReady, unreadyPartnerIds } from "../partners/wa-readiness";
import { newId } from "../../shared/id";
import { allocate } from "../allocation/allocate";
import { buildCandidates, supplyBatchOf, type DemandCandidate } from "../demand/service";
import { freeCapacityKg, usedPartnerCapacity } from "../partners/capacity";
import { formatKg, formatRupiah, offerMessage, redistributeBlockedByWaMessage } from "./messages";
import { matchPartnerWaitlist } from "../requests/service";
import { findRequestLines } from "../../db/repo/requests";
import { ensurePartnerOnboarding } from "../wa/onboarding";
import type { RedistributedOffer } from "./outcome";
import { assertTransition, OFFER_DEADLINE_MINUTES } from "./state";

export interface ExpiredOfferResult {
  expired: string;
  redistributed: RedistributedOffer | null;
}

export type BatchOfferExpiry = ExpiredOfferResult;

/**
 * Nego yang kedaluwarsa tanpa keputusan LPI ditutup jujur: pending keputusan
 * dibatalkan, mitra dan LPI masing-masing dikabari sekali. Diam bukan izin.
 */
async function closeExpiredNegotiation(exec: Executor, offer: OfferRecord): Promise<void> {
  if (offer.status !== "negotiating") return;
  await cancelOfferDecidePendings(exec, offer.id);
  const [batch, partner] = await Promise.all([
    findBatch(exec, offer.batchId),
    findPartner(exec, offer.partnerId),
  ]);
  const fish = batch ? `${batch.species} grade ${batch.grade} ` : "";
  const kg = offer.negotiatedKg ?? offer.kg;
  const price = offer.negotiatedPricePerKg ?? offer.pricePerKg;
  await enqueueNotification(exec, {
    partnerId: offer.partnerId,
    text:
      `Maaf Pak/Bu, usulan nego ${fish}${formatKg(kg)} di ${formatRupiah(price)}/kg tadi ` +
      "sudah lewat batas waktunya tanpa keputusan, jadi belum bisa saya kunci ya. " +
      "Kalau masih butuh, sebutkan lagi saja, saya cekkan yang terbaru.",
    dedupeKey: `nego-expired-mitra:${offer.id}`,
  });
  await enqueueNotification(exec, {
    partnerId: PELELANG_ID,
    text:
      `Untuk Bapak/Ibu pelelang: usulan nego ${partner?.name ?? "mitra"} ${fish}` +
      `${formatKg(kg)} di ${formatRupiah(price)}/kg sudah lewat batas waktunya tanpa ` +
      "keputusan, jadi saya tutup ya.",
    dedupeKey: `nego-expired-pelelang:${offer.id}`,
  });
}

/**
 * Expire semua offer aktif (sent/negotiating) milik satu batch lalu alihkan
 * jatahnya ke kandidat yang cocok dengan grade terbaru. Dipakai saat grade batch
 * turun: penawaran harga grade A tidak berlaku lagi, jatah pindah ke pengolah.
 */
export async function expireOffersForBatchInTx(
  exec: Executor,
  batchId: string,
  reason = "batch_downgraded",
  ctx?: AuditContext,
): Promise<BatchOfferExpiry[]> {
  const rows = await findOffers(exec, { batchId });
  const active = rows.filter((offer) => offer.status === "sent" || offer.status === "negotiating");
  const results: BatchOfferExpiry[] = [];
  for (const offer of active) {
    const fresh = await findOfferForUpdate(exec, offer.id);
    if (!fresh || (fresh.status !== "sent" && fresh.status !== "negotiating")) continue;
    assertTransition(fresh.status, "expired");
    await setOfferStatus(exec, fresh.id, "expired");
    await closeExpiredNegotiation(exec, fresh);
    await logEvent(exec, "offer.expired", fresh.id, { reason }, ctx);
    // Di dalam transaksi pemanggil pencocokan antrean tidak bisa jalan.
    // Redistribusi biasa tetap dipakai untuk turun grade, antrean dicocokkan
    // scheduler dan pemicu berikutnya dari stok yang masih bebas.
    results.push({ expired: fresh.id, redistributed: await redistributeInTx(exec, fresh, ctx) });
  }
  return results;
}

/** Alihkan jatah offer yang ditolak/kedaluwarsa ke mitra berikutnya yang cocok. */
export async function redistributeInTx(
  exec: Executor,
  offer: OfferRecord,
  ctx?: AuditContext,
  now: Date = new Date(),
): Promise<RedistributedOffer | null> {
  const freshOffer = await findOfferForUpdate(exec, offer.id);
  if (
    !freshOffer ||
    (freshOffer.status !== "rejected" && freshOffer.status !== "expired") ||
    freshOffer.redistributedOfferId
  ) {
    return null;
  }
  offer = freshOffer;
  const batch = await findBatch(exec, offer.batchId);
  if (!batch) return null;
  await lockPartnerRows(exec);
  const batchOffers = await findOffers(exec, { batchId: offer.batchId });
  const alreadyOffered = new Set(batchOffers.map((o) => o.partnerId));
  // Kapasitas global hari ini, bukan cuma offer batch ini: mitra yang sudah
  // penuh dari batch lain (atau kebutuhannya habis) tidak boleh menerima alihan.
  const used = await usedPartnerCapacity(exec);
  const supply = supplyBatchOf(batch);
  // Mode baileys: mitra tanpa nomor WhatsApp siap dilewati supaya jatah tidak berhenti
  // di offer yang pesannya gagal permanen.
  const unready = await unreadyPartnerIds(exec);
  const reachable = await buildCandidates(
    exec,
    { ...supply, kg: offer.kg },
    { usedCapacity: used, excludePartnerIds: alreadyOffered },
  );
  const blocked = reachable.filter((candidate) => unready.has(candidate.partner.id));
  const candidates = reachable.filter((candidate) => !unready.has(candidate.partner.id));
  // Stok yang sedang ditahan permintaan mitra lain tidak ikut dialihkan.
  const committed = await sumCommittedKgByBatch(exec, [batch.id]);
  const freeKg = Math.max(0, batch.kg - (committed.get(batch.id) ?? 0));
  const lines = allocate({ ...supply, kg: Math.min(offer.kg, freeKg) }, candidates);
  const line = lines[0];
  if (!line) {
    await notifyRedistributeBlockedByWa(exec, offer, batch, blocked, ctx);
    return null;
  }
  const deadline = new Date(now.getTime() + OFFER_DEADLINE_MINUTES * 60_000);
  const row: NewOfferRow = {
    id: newId(),
    allocationId: offer.allocationId,
    batchId: offer.batchId,
    partnerId: line.partnerId,
    kg: line.kg,
    pricePerKg: line.pricePerKg,
    status: "sent",
    deadlineAt: deadline,
  };
  await insertOffers(exec, [row]);
  await setOfferRedistributed(exec, offer.id, row.id);
  await ensurePartnerOnboarding(exec, row.partnerId);
  await enqueueNotification(exec, {
    partnerId: row.partnerId,
    text: offerMessage({
      offerId: row.id,
      species: batch.species,
      grade: batch.grade,
      kg: row.kg,
      pricePerKg: row.pricePerKg,
      deadlineAt: deadline,
      redistributed: true,
    }),
    dedupeKey: `offer:${row.id}`,
  });
  await logEvent(exec, "offer.redistributed", row.id, { from: offer.id, ...row }, ctx);
  return { ...row, partnerName: line.partnerName };
}

/**
 * Alih-alih gagal senyap: kalau jatah tidak bisa dialihkan hanya karena kandidat yang cocok
 * belum punya nomor WhatsApp siap, pelelang diberi tahu lewat notifikasi + event audit.
 */
async function notifyRedistributeBlockedByWa(
  exec: Executor,
  offer: OfferRecord,
  batch: BatchRecord,
  blocked: DemandCandidate[],
  ctx?: AuditContext,
): Promise<void> {
  if (blocked.length === 0) return;
  await logEvent(
    exec,
    "offer.redistribute_blocked",
    offer.id,
    {
      reason: "partner_wa_missing",
      candidates: blocked.map((candidate) => candidate.partner.id),
    },
    ctx,
  );
  await enqueueNotification(exec, {
    partnerId: PELELANG_ID,
    text: redistributeBlockedByWaMessage({
      species: batch.species,
      kg: offer.kg,
      partnerNames: blocked.map((candidate) => candidate.partner.name),
    }),
    dedupeKey: `wa-blocked:${offer.id}`,
  });
}

export interface ManualRedistributeInput {
  partnerId: string;
  kg?: number;
  pricePerKg?: number;
}

export async function redistributeOffer(
  offerId: string,
  ctx?: AuditContext,
  manual?: ManualRedistributeInput,
): Promise<RedistributedOffer | null> {
  return getDb().transaction(async (tx) => {
    const offer = await findOfferForUpdate(tx, offerId);
    if (!offer) throw new NotFoundError("Penawaran tidak ditemukan.", "OFFER_NOT_FOUND");
    // Guardrail #2: redistribusi ditolak bila alokasi induk belum disetujui pelelang.
    const alloc = await findAllocationForUpdate(tx, offer.allocationId);
    if (!alloc || alloc.status !== "approved") {
      throw new ConflictError(
        "Approval gate: alokasi belum disetujui pelelang.",
        "APPROVAL_GATE_LOCKED",
      );
    }
    if (offer.status !== "rejected" && offer.status !== "expired") {
      throw new ConflictError(
        `Penawaran berstatus ${offer.status}, hanya offer rejected/expired yang bisa dialihkan ulang.`,
        "INVALID_STATE_TRANSITION",
      );
    }
    if (offer.redistributedOfferId) {
      throw new ConflictError(
        "Penawaran ini sudah pernah dialihkan ulang ke mitra lain.",
        "INVALID_STATE_TRANSITION",
      );
    }
    if (!manual) return redistributeInTx(tx, offer, ctx);

    const batch = await findBatch(tx, offer.batchId);
    if (!batch) throw new NotFoundError("Batch tidak ditemukan.", "BATCH_NOT_FOUND");
    await lockPartnerRows(tx);
    const partner = await findPartner(tx, manual.partnerId);
    if (!partner) throw new NotFoundError("Mitra tujuan tidak ditemukan.", "PARTNER_NOT_FOUND");
    if (!partner.grades.includes(batch.grade)) {
      throw new ValidationError(
        `${partner.name} tidak menerima Grade ${batch.grade}.`,
        "VALIDATION_ERROR",
      );
    }
    // Mitra pilihan manusia yang nomornya belum siap ditolak eksplisit, bukan dikirimi offer
    // yang tidak akan pernah sampai.
    await assertPartnersWaReady(tx, [partner.id]);
    const targetKg = manual.kg ?? offer.kg;
    const targetPrice = manual.pricePerKg ?? partner.basePrice;
    if (targetKg <= 0 || targetPrice <= 0) {
      throw new ValidationError(
        "Berat dan harga pengalihan harus lebih dari 0.",
        "VALIDATION_ERROR",
      );
    }
    if (batch.boundPartnerId !== null && batch.boundPartnerId !== partner.id) {
      throw new ValidationError("Batch ini terikat untuk mitra lain.", "VALIDATION_ERROR");
    }
    const batchOffers = await findOffers(tx, { batchId: batch.id });
    if (batchOffers.some((row) => row.partnerId === partner.id)) {
      throw new ValidationError(
        "Mitra tujuan sudah pernah ditawari batch ini.",
        "VALIDATION_ERROR",
      );
    }
    const committed = await sumCommittedKgByBatch(tx, [batch.id]);
    const freeStockKg = Math.max(0, batch.kg - (committed.get(batch.id) ?? 0));
    if (targetKg > freeStockKg + 1e-9) {
      throw new ConflictError("Sisa stok batch tidak mencukupi.", "INSUFFICIENT_STOCK");
    }
    const used = await usedPartnerCapacity(tx);
    const freeKg = freeCapacityKg(partner.capacityKg, used.get(partner.id) ?? 0);
    if (targetKg > freeKg + 1e-9) {
      throw new ConflictError(
        `Kapasitas bebas ${partner.name} tersisa ${freeKg} kg.`,
        "CAPACITY_EXCEEDED",
      );
    }
    const deadline = new Date(Date.now() + OFFER_DEADLINE_MINUTES * 60_000);
    const row: NewOfferRow = {
      id: newId(),
      allocationId: offer.allocationId,
      batchId: offer.batchId,
      partnerId: partner.id,
      kg: targetKg,
      pricePerKg: targetPrice,
      status: "sent",
      deadlineAt: deadline,
    };
    await insertOffers(tx, [row]);
    await setOfferRedistributed(tx, offer.id, row.id);
    await ensurePartnerOnboarding(tx, row.partnerId);
    await enqueueNotification(tx, {
      partnerId: row.partnerId,
      text: offerMessage({
        offerId: row.id,
        species: batch.species,
        grade: batch.grade,
        kg: row.kg,
        pricePerKg: row.pricePerKg,
        deadlineAt: deadline,
        redistributed: true,
      }),
      dedupeKey: `offer:${row.id}`,
    });
    await logEvent(
      tx,
      "offer.redistributed",
      row.id,
      { from: offer.id, manual: true, ...row },
      ctx,
    );
    return { ...row, partnerName: partner.name };
  });
}

async function matchedTouchesBatch(requestIds: string[], batchId: string): Promise<boolean> {
  for (const requestId of requestIds) {
    const lines = await findRequestLines(getDb(), requestId);
    if (lines.some((line) => line.batchId === batchId)) return true;
  }
  return false;
}

/** Poller kedaluwarsa: offer lewat deadline jadi expired lalu redistribusi. */
export async function expireOffers(
  now = new Date(),
  ctx?: AuditContext,
): Promise<ExpiredOfferResult[]> {
  const db = getDb();
  const stale = await findExpirableOffers(db, now);
  const results: ExpiredOfferResult[] = [];
  for (const offer of stale) {
    const expiredOne = await db.transaction(async (tx) => {
      const fresh = await findOfferForUpdate(tx, offer.id);
      if (!fresh || (fresh.status !== "sent" && fresh.status !== "negotiating")) return null;
      assertTransition(fresh.status, "expired");
      await setOfferStatus(tx, offer.id, "expired");
      await closeExpiredNegotiation(tx, fresh);
      await logEvent(tx, "offer.expired", offer.id, {}, ctx);
      return fresh;
    });
    if (!expiredOne) continue;
    const matched = await matchPartnerWaitlist(now, {}, ctx);
    const next = (await matchedTouchesBatch(matched, offer.batchId))
      ? null
      : await db.transaction(async (tx) => {
          const fresh = await findOfferForUpdate(tx, offer.id);
          if (!fresh) return null;
          const redistributed = await redistributeInTx(tx, fresh, ctx, now);
          if (!redistributed && (await syncAllocationCompletion(tx, fresh.allocationId))) {
            await logEvent(tx, "allocation.completed", fresh.allocationId, { auto: true }, ctx);
          }
          return redistributed;
        });
    results.push({ expired: offer.id, redistributed: next });
  }
  return results;
}
