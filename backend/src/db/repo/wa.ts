import { and, desc, eq, gte, ne, sql } from "drizzle-orm";
import { newId } from "../../shared/id";
import { WA_HISTORY_LIMIT, WA_HISTORY_WINDOW_MINUTES } from "../../shared/limits";
import { inboundMessages, outbox, user, waAccounts, waPendingActions } from "../schema";
import type { Executor } from "../types";

export interface WaAccountRecord {
  phone: string;
  role: string;
  userId: string;
  partnerId: string | null;
  status: string;
  verificationMethod: string;
  verifiedAt: Date | null;
}

export type WaVerificationMethod = "directory" | "otp";

function toWaAccount(row: typeof waAccounts.$inferSelect): WaAccountRecord {
  return {
    phone: row.phone,
    role: row.role,
    userId: row.userId,
    partnerId: row.partnerId ?? null,
    status: row.status,
    verificationMethod: row.verificationMethod,
    verifiedAt: row.verifiedAt ?? null,
  };
}

export async function findWaAccount(
  exec: Executor,
  phone: string,
): Promise<WaAccountRecord | null> {
  const [row] = await exec.select().from(waAccounts).where(eq(waAccounts.phone, phone));
  return row ? toWaAccount(row) : null;
}

/** Daftarkan/segarkan nomor terverifikasi. Idempoten per nomor. */
export async function upsertWaAccount(
  exec: Executor,
  input: {
    phone: string;
    role: string;
    userId: string;
    partnerId: string | null;
    method: WaVerificationMethod;
    status?: "verified" | "pending";
  },
): Promise<void> {
  await exec
    .insert(waAccounts)
    .values({
      phone: input.phone,
      role: input.role,
      userId: input.userId,
      partnerId: input.partnerId,
      status: input.status ?? "verified",
      verificationMethod: input.method,
      verifiedAt: input.status === "pending" ? null : new Date(),
    })
    .onDuplicateKeyUpdate({
      set: {
        role: input.role,
        userId: input.userId,
        partnerId: input.partnerId,
        status: input.status ?? "verified",
        verificationMethod: input.method,
        verifiedAt: input.status === "pending" ? null : new Date(),
      },
    });
}
/** Nomor yang tercatat di wa_accounts tetapi belum terverifikasi (status selain `verified`). */
export async function findNonVerifiedWaPhones(exec: Executor): Promise<Set<string>> {
  const rows = await exec
    .select({ phone: waAccounts.phone })
    .from(waAccounts)
    .where(ne(waAccounts.status, "verified"));
  return new Set(rows.map((row) => row.phone));
}

/** Akun Better Auth milik mitra (untuk identitas aktor saat wa_accounts belum ada). */
export async function findUserIdByPartnerId(
  exec: Executor,
  partnerId: string,
): Promise<string | null> {
  const [row] = await exec
    .select({ id: user.id })
    .from(user)
    .where(eq(user.partnerId, partnerId))
    .limit(1);
  return row?.id ?? null;
}

/** Akun pelelang pertama (untuk identitas aktor WA pelelang). */
export async function findPelelangUserId(exec: Executor): Promise<string | null> {
  const [row] = await exec
    .select({ id: user.id })
    .from(user)
    .where(eq(user.role, "pelelang"))
    .orderBy(user.createdAt, user.id)
    .limit(1);
  return row?.id ?? null;
}

type PendingRow = typeof waPendingActions.$inferSelect;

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

export interface WaTurn {
  direction: "in" | "out";
  text: string;
  at: Date;
  /** Terisi untuk pesan masuk (id baris inbound_messages). */
  inboundId?: string;
}

/**
 * Riwayat percakapan untuk konteks multi-turn: pesan masuk dari nomor ini +
 * pesan keluar ke aktor yang sama, diurutkan waktu. Dipakai supaya agent paham
 * balasan pendek seperti "ya, lanjut".
 */
export async function findWaHistory(
  exec: Executor,
  opts: {
    phone: string;
    partnerScopeId: string;
    limit?: number;
    windowMinutes?: number;
    /** Pesan masuk yang sedang diproses; jangan ikut jadi riwayat. */
    excludeInboundId?: string;
  },
): Promise<WaTurn[]> {
  const limit = opts.limit ?? WA_HISTORY_LIMIT;
  const windowMinutes = opts.windowMinutes ?? WA_HISTORY_WINDOW_MINUTES;
  const since = new Date(Date.now() - windowMinutes * 60_000);

  const inboundRows = await exec
    .select({ id: inboundMessages.id, text: inboundMessages.text, at: inboundMessages.createdAt })
    .from(inboundMessages)
    .where(and(eq(inboundMessages.fromPhone, opts.phone), gte(inboundMessages.createdAt, since)))
    .orderBy(desc(inboundMessages.createdAt))
    .limit(limit + 1);
  // Semua pesan keluar ke aktor ini (balasan agent, balasan penawaran, notifikasi)
  // ikut jadi giliran "assistant" sesuai dokumen (ARCHITECTURE: outbox aktor).
  const outboxRows = await exec
    .select({ text: outbox.text, at: outbox.createdAt })
    .from(outbox)
    .where(and(eq(outbox.partnerId, opts.partnerScopeId), gte(outbox.createdAt, since)))
    .orderBy(desc(outbox.createdAt))
    .limit(limit);

  const turns: WaTurn[] = [
    ...inboundRows
      .filter((row) => row.id !== opts.excludeInboundId)
      .map((row) => ({
        direction: "in" as const,
        text: row.text,
        at: row.at,
        inboundId: row.id,
      })),
    ...outboxRows.map((row) => ({ direction: "out" as const, text: row.text, at: row.at })),
  ];
  // Presisi DATETIME hanya sampai detik: bila seri, pesan keluar dianggap mendahului
  // balasan masuk (notifikasi dulu dikirim, baru dibalas).
  return turns
    .sort((a, b) => {
      const diff = a.at.getTime() - b.at.getTime();
      if (diff !== 0) return diff;
      if (a.direction === b.direction) return 0;
      return a.direction === "out" ? -1 : 1;
    })
    .slice(-limit);
}

/**
 * Klaim perkenalan pertama untuk nomor+peran ini. True hanya untuk pemanggil
 * pertama; pesan bersamaan berikutnya False. Pengaman terakhir tetap
 * dedupe_key outbox, jadi intro tidak dobel walau dua klaim balapan.
 */
export async function claimWaOnboarding(
  exec: Executor,
  input: { phone: string; role: string; partnerId: string | null },
): Promise<boolean> {
  const result = await exec.execute(
    sql`INSERT IGNORE INTO wa_onboardings (phone, role, partner_id) VALUES (${input.phone}, ${input.role}, ${input.partnerId})`,
  );
  const header = Array.isArray(result) ? result[0] : result;
  return Boolean(
    header &&
    typeof header === "object" &&
    "affectedRows" in header &&
    Number((header as { affectedRows: unknown }).affectedRows) > 0,
  );
}
