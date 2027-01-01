import { subtotalKg, subtotalLines } from "../../shared/money";
import { and, desc, eq } from "drizzle-orm";
import { liveEnvNumber } from "../../config/env";
import { getDb } from "../../db/client";
import { findAllocation, findAllocationLines } from "../../db/repo/allocations";
import { findBatch, findBatchesByIds } from "../../db/repo/batches";
import { findDeal } from "../../db/repo/deals";
import { findCriticalBatchAlert } from "../../db/repo/initiative";
import { findOffer } from "../../db/repo/offers";
import { findPartner } from "../../db/repo/partners";
import { findPartnerRequest, findRequestLines } from "../../db/repo/requests";
import { waPendingActions } from "../../db/schema";
import type { Executor } from "../../db/types";
import { remainingMinutes } from "../allocation/freshness";
import { formatKg, formatRupiah } from "../offers/messages";
import type { PendingKind } from "./pending-kinds";
import { finishPending, listPendingActionsByRole, type PendingActionRecord } from "./pending-store";

/**
 * Keputusan LPI yang dikejar ringkasan ini. Jenis lain di wa_pending_actions
 * tetap memakai balasan YA/BATAL lama, tetapi tidak ikut digest supaya LPI
 * hanya dikabari keputusan stok dan harga yang benar-benar menggantung.
 */
export const DECISION_KINDS = [
  "offer.decide",
  "request.decide",
  "batch.rescue",
  "allocation.approve",
  "deal.weigh",
  "deal.cancel.request",
] as const satisfies readonly PendingKind[];

export type DecisionKind = (typeof DECISION_KINDS)[number];

/**
 * Ambang tunggu per jenis. Permintaan dan batch kritis hanya hidup 15 menit,
 * rencana alokasi pending-nya 10 menit, jadi ambang seragam 15 menit akan
 * datang sesudah keputusannya mati. Nego mengikuti deadline offer 30 menit.
 */
export const DECISION_WAIT_MINUTES: Record<DecisionKind, number> = {
  "offer.decide": 15,
  "request.decide": 10,
  "batch.rescue": 10,
  "allocation.approve": 5,
  "deal.weigh": 10,
  "deal.cancel.request": 10,
};
export const DECISION_DIGEST_COOLDOWN_MINUTES = 30;

export interface PendingDecision {
  pending: PendingActionRecord;
  kind: DecisionKind;
  label: string;
  partnerName: string;
  species: string;
  grade: string;
  kg: number;
  pricePerKg: number | null;
  subtotal: number;
  waitingMinutes: number;
  thresholdMinutes: number;
  overdue: boolean;
  heldKg: number;
  atRiskKg: number;
  freshnessMinutes: number | null;
  expiresAt: Date;
  line: string;
}

export interface PendingDecisionDigestResult {
  sent: boolean;
  decisions: PendingDecision[];
  overdue: number;
  message: string | null;
  dedupeKey: string | null;
  reason: "sent" | "disabled" | "none" | "not_overdue" | "cooldown";
}

function isDecisionKind(kind: PendingKind): kind is DecisionKind {
  return (DECISION_KINDS as readonly string[]).includes(kind);
}

export function waitingMinutes(createdAt: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - createdAt.getTime()) / 60_000));
}

function thresholdFor(kind: DecisionKind, override?: number): number {
  if (override !== undefined) return Math.max(0, override);
  return Math.max(
    0,
    liveEnvNumber(
      `PENDING_DECISION_WAIT_${kind.replace(".", "_").toUpperCase()}_MINUTES`,
      DECISION_WAIT_MINUTES[kind],
    ),
  );
}

function decisionLine(input: Omit<PendingDecision, "line">): string {
  const price =
    input.pricePerKg === null
      ? `nilai rencana ${formatRupiah(input.subtotal)}`
      : `${formatRupiah(input.pricePerKg)}/kg, subtotal ${formatRupiah(input.subtotal)}`;
  const stock =
    input.heldKg > 0
      ? `stok tertahan ${formatKg(input.heldKg)}`
      : input.kind === "batch.rescue"
        ? `stok belum ditahan, yang berisiko ${formatKg(input.atRiskKg)}`
        : `stok belum ditawarkan, rencana ${formatKg(input.atRiskKg)}`;
  const freshness =
    input.freshnessMinutes === null ? "" : `, sisa segar sekitar ${input.freshnessMinutes} menit`;
  return (
    `${input.label} ${input.partnerName}: ${input.species} grade ${input.grade} ` +
    `${formatKg(input.kg)} di ${price}, menunggu ${input.waitingMinutes} menit, ${stock}${freshness}.`
  );
}

function finishDecision(input: Omit<PendingDecision, "line">): PendingDecision {
  return { ...input, line: decisionLine(input) };
}

async function describeDecision(
  exec: Executor,
  pending: PendingActionRecord,
  now: Date,
  thresholdOverride?: number,
): Promise<PendingDecision | null> {
  if (!isDecisionKind(pending.kind) || pending.expiresAt <= now) return null;
  const kind = pending.kind;
  const payload = pending.payload;
  const waited = waitingMinutes(pending.createdAt, now);
  const threshold = thresholdFor(kind, thresholdOverride);
  const base = {
    pending,
    kind,
    waitingMinutes: waited,
    thresholdMinutes: threshold,
    overdue: waited >= threshold,
    expiresAt: pending.expiresAt,
  };

  if (kind === "offer.decide") {
    const offer = await findOffer(exec, String(payload.offer_id));
    if (!offer || offer.status !== "negotiating") return null;
    const kg = offer.negotiatedKg ?? offer.kg;
    const pricePerKg = offer.negotiatedPricePerKg ?? Number(payload.price_per_kg);
    if (kg !== Number(payload.kg) || pricePerKg !== Number(payload.price_per_kg)) return null;
    const batch = await findBatch(exec, offer.batchId);
    if (!batch) return null;
    return finishDecision({
      ...base,
      label: "Nego",
      partnerName: String(payload.partner_name),
      species: batch.species,
      grade: batch.grade,
      kg,
      pricePerKg,
      subtotal: subtotalKg(kg, pricePerKg),
      heldKg: kg,
      atRiskKg: kg,
      freshnessMinutes: remainingMinutes(batch, now),
    });
  }

  if (kind === "request.decide") {
    const request = await findPartnerRequest(exec, String(payload.request_id));
    if (!request || request.status !== "hold") return null;
    if (
      request.fulfilledKg !== Number(payload.kg) ||
      request.pricePerKg !== Number(payload.price_per_kg) ||
      request.subtotal !== Number(payload.subtotal)
    ) {
      return null;
    }
    const lines = await findRequestLines(exec, request.id);
    const batches = await findBatchesByIds(
      exec,
      lines.map((line) => line.batchId),
    );
    return finishDecision({
      ...base,
      label: "Permintaan",
      partnerName: String(payload.partner_name),
      species: request.species,
      grade: request.grade,
      kg: request.fulfilledKg,
      pricePerKg: request.pricePerKg,
      subtotal: request.subtotal,
      heldKg: request.fulfilledKg,
      atRiskKg: request.fulfilledKg,
      freshnessMinutes:
        batches.length > 0
          ? Math.min(...batches.map((batch) => remainingMinutes(batch, now)))
          : null,
    });
  }

  if (kind === "batch.rescue") {
    const alert = await findCriticalBatchAlert(exec, String(payload.alert_id));
    if (!alert || alert.status !== "pending" || alert.expiresAt <= now) return null;
    const batch = await findBatch(exec, alert.batchId);
    if (!batch) return null;
    return finishDecision({
      ...base,
      label: "Batch kritis",
      partnerName: String(payload.partner_name),
      species: batch.species,
      grade: String(payload.grade),
      kg: alert.kg,
      pricePerKg: alert.pricePerKg,
      subtotal: alert.subtotal,
      heldKg: 0,
      atRiskKg: alert.freeKg,
      freshnessMinutes: remainingMinutes(batch, now),
    });
  }

  if (kind === "deal.weigh" || kind === "deal.cancel.request") {
    const deal = await findDeal(exec, String(payload.deal_id));
    if (!deal || deal.status === "cancelled") return null;
    if (kind === "deal.cancel.request" && deal.status !== "locked") return null;
    const batch = await findBatch(exec, deal.batchId);
    if (!batch) return null;
    const kg = kind === "deal.weigh" ? Number(payload.actual_kg) : Number(payload.kg);
    return finishDecision({
      ...base,
      label: kind === "deal.weigh" ? "Koreksi timbang" : "Permintaan batal",
      partnerName: String(payload.partner_name),
      species: batch.species,
      grade: batch.grade,
      kg,
      pricePerKg: deal.pricePerKg,
      subtotal: Number(payload.receivable),
      heldKg: deal.actualKg ?? deal.kg,
      atRiskKg: deal.actualKg ?? deal.kg,
      freshnessMinutes: remainingMinutes(batch, now),
    });
  }

  const allocation = await findAllocation(exec, String(payload.allocation_id));
  if (!allocation || allocation.status !== "draft") return null;
  const lines = await findAllocationLines(exec, allocation.id);
  if (lines.length === 0) return null;
  const batches = await findBatchesByIds(
    exec,
    lines.map((line) => line.batchId),
  );
  const partnerIds = [...new Set(lines.map((line) => line.partnerId))];
  const partnerNames: string[] = [];
  for (const partnerId of partnerIds) {
    const partner = await findPartner(exec, partnerId);
    partnerNames.push(partner?.name ?? "mitra");
  }
  const species = [...new Set(batches.map((batch) => batch.species))].join(", ") || "ikan";
  const grades = [...new Set(batches.map((batch) => batch.grade))].join("/");
  const kg = lines.reduce((sum, line) => sum + line.kg, 0);
  const subtotal = subtotalLines(lines);
  return finishDecision({
    ...base,
    label: "Rencana alokasi",
    partnerName: partnerNames.join(", "),
    species,
    grade: grades || "-",
    kg,
    pricePerKg: lines.length === 1 ? (lines[0]?.pricePerKg ?? null) : null,
    subtotal,
    heldKg: 0,
    atRiskKg: kg,
    freshnessMinutes:
      batches.length > 0 ? Math.min(...batches.map((batch) => remainingMinutes(batch, now))) : null,
  });
}

function compareDecisions(a: PendingDecision, b: PendingDecision): number {
  const freshA = a.freshnessMinutes ?? Number.POSITIVE_INFINITY;
  const freshB = b.freshnessMinutes ?? Number.POSITIVE_INFINITY;
  if (freshA !== freshB) return freshA - freshB;
  const stockA = Math.max(a.heldKg, a.atRiskKg);
  const stockB = Math.max(b.heldKg, b.atRiskKg);
  if (stockA !== stockB) return stockB - stockA;
  if (a.waitingMinutes !== b.waitingMinutes) return b.waitingMinutes - a.waitingMinutes;
  return a.pending.createdAt.getTime() - b.pending.createdAt.getTime();
}

/** Inventaris keputusan LPI yang masih valid, urut risiko nyata. */
export async function listPendingDecisions(
  actorId: string,
  now: Date = new Date(),
  options: { exec?: Executor; thresholdMinutes?: number } = {},
): Promise<PendingDecision[]> {
  const exec = options.exec ?? getDb();
  void actorId;
  const pending = options.exec
    ? await listPendingActionsInExec(exec, now)
    : await listPendingActionsByRole("pelelang", now);
  const decisions: PendingDecision[] = [];
  for (const row of pending) {
    const decision = await describeDecision(exec, row, now, options.thresholdMinutes);
    if (decision) decisions.push(decision);
  }
  return decisions.sort(compareDecisions);
}

async function listPendingActionsInExec(exec: Executor, now: Date): Promise<PendingActionRecord[]> {
  const rows = await exec
    .select()
    .from(waPendingActions)
    .where(and(eq(waPendingActions.role, "pelelang"), eq(waPendingActions.status, "pending")))
    .orderBy(desc(waPendingActions.createdAt));
  return rows
    .filter((row) => row.expiresAt > now)
    .map((row) => ({
      id: row.id,
      actorId: row.actorId,
      role: row.role,
      kind: row.kind as PendingKind,
      summary: row.summary,
      payload: (row.payload ?? {}) as Record<string, unknown>,
      status: "pending" as const,
      result: row.result ?? null,
      expiresAt: row.expiresAt,
      consumedAt: row.consumedAt ?? null,
      createdAt: row.createdAt,
    }));
}

/**
 * Urutan balasan nomor harus sama dengan urutan ringkasan. Keputusan valid
 * yang dikejar ditaruh di depan urut risiko, pending lain sesudahnya.
 */
export async function sortPendingForReply(
  actorId: string,
  pending: PendingActionRecord[],
  now: Date = new Date(),
): Promise<PendingActionRecord[]> {
  const decisions = await listPendingDecisions(actorId, now);
  const orderedIds = decisions.map((decision) => decision.pending.id);
  const byId = new Map(pending.map((row) => [row.id, row]));
  const front = orderedIds
    .map((id) => byId.get(id))
    .filter((row): row is PendingActionRecord => row !== undefined);
  const frontIds = new Set(front.map((row) => row.id));
  const rest: PendingActionRecord[] = [];
  for (const row of pending) {
    if (frontIds.has(row.id)) continue;
    if (isDecisionKind(row.kind)) {
      // Keputusan yang sudah tidak valid tidak boleh tetap bisa dieksekusi
      // lewat nomor di belakang daftar ringkasan.
      await finishPending(
        row.id,
        { status: "cancelled", result: "keputusan sudah tidak valid" },
        now,
        ["pending"],
      );
      continue;
    }
    rest.push(row);
  }
  return [...front, ...rest];
}

export function pendingDecisionsMessage(
  decisions: PendingDecision[],
  options: { digest?: boolean } = {},
): string {
  if (decisions.length === 0) {
    return "Pak/Bu, saat ini tidak ada keputusan yang menunggu Bapak/Ibu. Semua sudah beres.";
  }
  const overdue = decisions.filter((decision) => decision.overdue).length;
  const opening = options.digest
    ? `Untuk Bapak/Ibu pelelang: ada ${decisions.length} keputusan yang menunggu, ` +
      `${overdue} sudah melewati ambang tunggu. Saya ringkas jadi satu pesan ya.`
    : `Pak/Bu, ada ${decisions.length} keputusan yang menunggu Bapak/Ibu:`;
  const lines = decisions.map((decision, index) => `${index + 1}. ${decision.line}`).join("\n");
  const reply =
    decisions.length === 1
      ? "Balas YA kalau setujui, atau TIDAK kalau belum bisa ya."
      : "Balas YA diikuti nomornya untuk menyetujui, atau TIDAK diikuti nomornya untuk menolak, " +
        "misalnya YA 1. Balas YA saja tidak saya jalankan supaya tidak tertukar.";
  return `${opening}\n\n${lines}\n\n${reply}`;
}
