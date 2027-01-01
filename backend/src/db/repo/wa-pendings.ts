import { and, eq } from "drizzle-orm";
import { newId } from "../../shared/id";
import { waPendingActions } from "../schema";
import type { Executor } from "../types";
import { PendingRow } from "./wa-accounts";

function payloadString(payload: unknown, key: string): string | null {
  if (!payload || typeof payload !== "object") return null;
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === "string" ? value : null;
}

async function findPendingByKind(
  exec: Executor,
  kind: string,
  actorId?: string,
): Promise<PendingRow[]> {
  const conditions = [eq(waPendingActions.kind, kind), eq(waPendingActions.status, "pending")];
  if (actorId) conditions.push(eq(waPendingActions.actorId, actorId));
  return exec
    .select()
    .from(waPendingActions)
    .where(and(...conditions));
}

async function upsertDecisionPending(
  exec: Executor,
  input: {
    actorId: string;
    kind: string;
    payloadKey: string;
    payloadId: string;
    payload: Record<string, unknown>;
    summary: string;
    expiresAt: Date;
    now: Date;
  },
): Promise<string> {
  const rows = await findPendingByKind(exec, input.kind, input.actorId);
  const same = rows.find((row) => payloadString(row.payload, input.payloadKey) === input.payloadId);
  if (same) {
    await exec
      .update(waPendingActions)
      .set({ summary: input.summary, payload: input.payload, expiresAt: input.expiresAt })
      .where(and(eq(waPendingActions.id, same.id), eq(waPendingActions.status, "pending")));
    return same.id;
  }
  const id = newId();
  await exec.insert(waPendingActions).values({
    id,
    actorId: input.actorId,
    role: "pelelang",
    kind: input.kind,
    summary: input.summary,
    payload: input.payload,
    status: "pending",
    expiresAt: input.expiresAt,
    createdAt: input.now,
  });
  return id;
}

async function cancelDecisionPendings(
  exec: Executor,
  kind: string,
  payloadKey: string,
  payloadId: string,
  result: string,
  now: Date,
): Promise<void> {
  const rows = await findPendingByKind(exec, kind);
  for (const row of rows) {
    if (payloadString(row.payload, payloadKey) !== payloadId) continue;
    await exec
      .update(waPendingActions)
      .set({ status: "cancelled", result, consumedAt: now })
      .where(and(eq(waPendingActions.id, row.id), eq(waPendingActions.status, "pending")));
  }
}

export interface OfferDecidePendingInput {
  actorId: string;
  offerId: string;
  partnerId: string;
  partnerName: string;
  kg: number;
  pricePerKg: number;
  summary: string;
  expiresAt: Date;
  now?: Date;
}

/**
 * Catat permintaan keputusan nego untuk pelelang di transaksi yang sama dengan
 * eskalasi nego. Usulan baru dari mitra yang sama menggantikan permintaan lama
 * untuk penawaran yang sama, supaya balasan YA pelelang tidak pernah
 * mengeksekusi harga yang sudah ditinggalkan mitra.
 */
export async function upsertOfferDecidePending(
  exec: Executor,
  input: OfferDecidePendingInput,
): Promise<void> {
  const now = input.now ?? new Date();
  const payload = {
    offer_id: input.offerId,
    partner_id: input.partnerId,
    partner_name: input.partnerName,
    kg: input.kg,
    price_per_kg: input.pricePerKg,
  };
  const rows = await findPendingByKind(exec, "offer.decide", input.actorId);
  const sameOffer = rows.filter((row) => payloadString(row.payload, "offer_id") === input.offerId);
  const identical = sameOffer.find(
    (row) =>
      JSON.stringify(row.payload) === JSON.stringify(payload) ||
      (payloadString(row.payload, "offer_id") === input.offerId &&
        Number((row.payload as Record<string, unknown>).price_per_kg) === input.pricePerKg &&
        Number((row.payload as Record<string, unknown>).kg) === input.kg),
  );
  for (const row of sameOffer) {
    if (identical && row.id === identical.id) continue;
    await exec
      .update(waPendingActions)
      .set({ status: "cancelled", result: "digantikan usulan nego terbaru", consumedAt: now })
      .where(and(eq(waPendingActions.id, row.id), eq(waPendingActions.status, "pending")));
  }
  if (identical) {
    await exec
      .update(waPendingActions)
      .set({ summary: input.summary, payload, expiresAt: input.expiresAt })
      .where(and(eq(waPendingActions.id, identical.id), eq(waPendingActions.status, "pending")));
    return;
  }
  await exec.insert(waPendingActions).values({
    id: newId(),
    actorId: input.actorId,
    role: "pelelang",
    kind: "offer.decide",
    summary: input.summary,
    payload,
    status: "pending",
    expiresAt: input.expiresAt,
    createdAt: now,
  });
}

/**
 * Tutup permintaan keputusan nego yang masih menunggu untuk satu penawaran,
 * misalnya sesudah pelelang memutuskannya lewat halaman web. Baris yang sedang
 * diklaim jalur WhatsApp berstatus consumed, jadi tidak ikut tertutup di sini.
 */
export async function cancelOfferDecidePendings(
  exec: Executor,
  offerId: string,
  now: Date = new Date(),
): Promise<void> {
  await cancelDecisionPendings(
    exec,
    "offer.decide",
    "offer_id",
    offerId,
    "sudah diputuskan lewat jalur lain",
    now,
  );
}

export interface RequestDecidePendingInput {
  actorId: string;
  requestId: string;
  partnerId: string;
  partnerName: string;
  species: string;
  grade: string;
  kg: number;
  pricePerKg: number;
  subtotal: number;
  summary: string;
  expiresAt: Date;
  now?: Date;
}

/** Pending keputusan permintaan mitra, dibuat deterministik saat stok ditahan. */
export async function upsertRequestDecidePending(
  exec: Executor,
  input: RequestDecidePendingInput,
): Promise<void> {
  const now = input.now ?? new Date();
  const payload = {
    request_id: input.requestId,
    partner_id: input.partnerId,
    partner_name: input.partnerName,
    species: input.species,
    grade: input.grade,
    kg: input.kg,
    price_per_kg: input.pricePerKg,
    subtotal: input.subtotal,
  };
  await upsertDecisionPending(exec, {
    actorId: input.actorId,
    kind: "request.decide",
    payloadKey: "request_id",
    payloadId: input.requestId,
    payload,
    summary: input.summary,
    expiresAt: input.expiresAt,
    now,
  });
}

export async function cancelRequestDecidePendings(
  exec: Executor,
  requestId: string,
  now: Date = new Date(),
): Promise<void> {
  await cancelDecisionPendings(
    exec,
    "request.decide",
    "request_id",
    requestId,
    "permintaan sudah diputuskan atau kedaluwarsa",
    now,
  );
}

export interface RescuePendingInput {
  actorId: string;
  alertId: string;
  batchId: string;
  partnerId: string;
  partnerName: string;
  species: string;
  grade: string;
  kg: number;
  pricePerKg: number;
  subtotal: number;
  downgrade: boolean;
  belowFloor: boolean;
  summary: string;
  expiresAt: Date;
  now?: Date;
}

/** Pending keputusan penyelamatan batch kritis, dibuat trigger deterministik. */
export async function upsertRescuePending(
  exec: Executor,
  input: RescuePendingInput,
): Promise<string> {
  const now = input.now ?? new Date();
  const payload = {
    alert_id: input.alertId,
    batch_id: input.batchId,
    partner_id: input.partnerId,
    partner_name: input.partnerName,
    species: input.species,
    grade: input.grade,
    kg: input.kg,
    price_per_kg: input.pricePerKg,
    subtotal: input.subtotal,
    downgrade: input.downgrade,
    below_floor: input.belowFloor,
  };
  return upsertDecisionPending(exec, {
    actorId: input.actorId,
    kind: "batch.rescue",
    payloadKey: "alert_id",
    payloadId: input.alertId,
    payload,
    summary: input.summary,
    expiresAt: input.expiresAt,
    now,
  });
}

export async function cancelRescuePendings(
  exec: Executor,
  alertId: string,
  now: Date = new Date(),
): Promise<void> {
  await cancelDecisionPendings(
    exec,
    "batch.rescue",
    "alert_id",
    alertId,
    "alert batch kritis sudah ditutup",
    now,
  );
}

/** Tutup pending approval alokasi yang sudah diputus lewat jalur lain. */
export async function cancelAllocationApprovePendings(
  exec: Executor,
  allocationId: string,
  now: Date = new Date(),
): Promise<void> {
  await cancelDecisionPendings(
    exec,
    "allocation.approve",
    "allocation_id",
    allocationId,
    "rencana alokasi sudah diputuskan",
    now,
  );
}

export interface DealDecisionPendingInput {
  actorId: string;
  kind: "deal.weigh" | "deal.cancel.request" | "deal.pay";
  payload: Record<string, unknown>;
  summary: string;
  expiresAt: Date;
  now?: Date;
}

/**
 * Pending keputusan deal. Payload identik dipakai ulang, payload baru untuk
 * deal yang sama menggantikan yang lama supaya YA tidak mengeksekusi angka basi.
 */
export async function upsertDealDecisionPending(
  exec: Executor,
  input: DealDecisionPendingInput,
): Promise<string> {
  const now = input.now ?? new Date();
  const dealId = payloadString(input.payload, "deal_id");
  const partnerId = payloadString(input.payload, "partner_id");
  const rows = await findPendingByKind(exec, input.kind, input.actorId);
  const related = rows.filter((row) => {
    if (dealId) return payloadString(row.payload, "deal_id") === dealId;
    return partnerId !== null && payloadString(row.payload, "partner_id") === partnerId;
  });
  const identical = related.find(
    (row) => JSON.stringify(row.payload) === JSON.stringify(input.payload),
  );
  for (const row of related) {
    if (identical && row.id === identical.id) continue;
    await exec
      .update(waPendingActions)
      .set({ status: "cancelled", result: "digantikan laporan terbaru", consumedAt: now })
      .where(and(eq(waPendingActions.id, row.id), eq(waPendingActions.status, "pending")));
  }
  if (identical) {
    await exec
      .update(waPendingActions)
      .set({ summary: input.summary, payload: input.payload, expiresAt: input.expiresAt })
      .where(and(eq(waPendingActions.id, identical.id), eq(waPendingActions.status, "pending")));
    return identical.id;
  }
  const id = newId();
  await exec.insert(waPendingActions).values({
    id,
    actorId: input.actorId,
    role: "pelelang",
    kind: input.kind,
    summary: input.summary,
    payload: input.payload,
    status: "pending",
    expiresAt: input.expiresAt,
    createdAt: now,
  });
  return id;
}
