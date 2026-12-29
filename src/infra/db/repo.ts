import { and, eq, inArray, sql } from "drizzle-orm";
import { allocate, negoFloor } from "../../modules/allocation/allocate";
import { assertTransition, type OfferStatus } from "../../modules/offers/state";
import type { BatchInput, Grade, Partner, RespondInput } from "../../shared/schemas";
import { enqueueSimulated } from "../whatsapp/simulated";
import { getDb } from "./client";
import {
  agentRuns,
  agentTrace,
  allocationLines,
  allocations,
  batches,
  deals,
  events,
  offers,
  partners,
} from "./schema";

const uuid = () => crypto.randomUUID();
export const OFFER_DEADLINE_MINUTES = 30;

function toPartner(row: typeof partners.$inferSelect): Partner {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind as Partner["kind"],
    capacityKg: row.capacityKg,
    grades: row.grades.split("") as Grade[],
    basePrice: row.basePrice,
    yesterdayPrice: row.yesterdayPrice,
    tengkulakPrice: row.tengkulakPrice,
  };
}

export async function listPartners(): Promise<Partner[]> {
  const rows = await getDb().select().from(partners);
  return rows.map(toPartner);
}

async function logEvent(type: string, entityId: string, payload: unknown): Promise<void> {
  await getDb().insert(events).values({ id: uuid(), type, entityId, payload });
}

export async function confirmBatches(inputs: BatchInput[]) {
  const db = getDb();
  const rows = inputs.map((b) => ({
    id: uuid(),
    species: b.species,
    kg: b.kg,
    grade: b.grade,
    ice: b.ice,
    status: "confirmed",
    landedAt: new Date(),
  }));
  await db.insert(batches).values(rows);
  for (const row of rows) await logEvent("batch.confirmed", row.id, row);
  return rows;
}

export async function planAllocation(batchIds: string[]) {
  const db = getDb();
  const batchRows = await db.select().from(batches).where(inArray(batches.id, batchIds));
  if (batchRows.length !== batchIds.length) throw new Error("Ada batchId yang tidak ditemukan.");
  const partnerList = await listPartners();
  const used = new Map<string, number>();
  const allocationId = uuid();
  const lines = batchRows.flatMap((b) =>
    allocate(
      { id: b.id, species: b.species, kg: b.kg, grade: b.grade as Grade },
      partnerList,
      used,
    ),
  );
  await db.insert(allocations).values({ id: allocationId, status: "draft" });
  if (lines.length > 0) {
    await db.insert(allocationLines).values(
      lines.map((l) => ({
        id: uuid(),
        allocationId,
        batchId: l.batchId,
        partnerId: l.partnerId,
        kg: l.kg,
        pricePerKg: l.pricePerKg,
        yesterdayPrice: l.yesterdayPrice,
        tengkulakPrice: l.tengkulakPrice,
        reason: l.reason,
      })),
    );
  }
  await logEvent("allocation.planned", allocationId, { lines });
  return { id: allocationId, status: "draft", items: lines };
}

export async function getAllocation(id: string) {
  const db = getDb();
  const [alloc] = await db.select().from(allocations).where(eq(allocations.id, id));
  if (!alloc) return null;
  const lines = await db.select().from(allocationLines).where(eq(allocationLines.allocationId, id));
  return { ...alloc, items: lines };
}

export async function approveAllocation(id: string) {
  const db = getDb();
  const alloc = await getAllocation(id);
  if (!alloc) throw new Error("Alokasi tidak ditemukan.");
  if (alloc.status !== "draft")
    throw new Error(`Alokasi berstatus ${alloc.status}, tidak bisa approve.`);
  await db
    .update(allocations)
    .set({ status: "approved", approvedAt: new Date() })
    .where(eq(allocations.id, id));
  await logEvent("allocation.approved", id, {});
  const sent = await sendOffers(id);
  return { id, status: "approved", offers: sent };
}

/** Kirim penawaran hanya untuk alokasi yang sudah approved (approval gate di server). */
export async function sendOffers(allocationId: string) {
  const db = getDb();
  const alloc = await getAllocation(allocationId);
  if (!alloc) throw new Error("Alokasi tidak ditemukan.");
  if (alloc.status !== "approved") {
    throw new Error("Approval gate: alokasi belum di-approve pelelang, penawaran tidak dikirim.");
  }
  const existing = await db.select().from(offers).where(eq(offers.allocationId, allocationId));
  if (existing.length > 0) return existing;
  const deadline = new Date(Date.now() + OFFER_DEADLINE_MINUTES * 60_000);
  const rows = alloc.items.map((l) => ({
    id: uuid(),
    allocationId,
    batchId: l.batchId,
    partnerId: l.partnerId,
    kg: l.kg,
    pricePerKg: l.pricePerKg,
    status: "sent",
    deadlineAt: deadline,
  }));
  if (rows.length > 0) await db.insert(offers).values(rows);
  for (const row of rows) {
    await enqueueSimulated(
      row.partnerId,
      `Penawaran Avisa: ${row.kg} kg, Rp${row.pricePerKg}/kg, balas sebelum ${deadline.toISOString()}.`,
      `offer:${row.id}`,
    );
    await logEvent("offer.sent", row.id, row);
  }
  return rows;
}

export async function listOffers(partnerId?: string) {
  const db = getDb();
  return partnerId
    ? db.select().from(offers).where(eq(offers.partnerId, partnerId))
    : db.select().from(offers);
}

export async function getOffer(id: string) {
  const [row] = await getDb().select().from(offers).where(eq(offers.id, id));
  return row ?? null;
}

async function lockDealInTx(
  tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  offer: typeof offers.$inferSelect,
  kg: number,
  pricePerKg: number,
) {
  // Reservasi stok: kunci baris batch, hitung deal terkunci, tolak kalau melebihi stok.
  await tx.execute(sql`SELECT id FROM batches WHERE id = ${offer.batchId} FOR UPDATE`);
  const [batch] = await tx.select().from(batches).where(eq(batches.id, offer.batchId));
  if (!batch) throw new Error("Batch tidak ditemukan.");
  const locked = await tx
    .select()
    .from(deals)
    .where(and(eq(deals.batchId, offer.batchId), eq(deals.status, "locked")));
  const reserved = locked.reduce((sum, d) => sum + d.kg, 0);
  if (reserved + kg > batch.kg + 1e-9) {
    throw new Error(
      `Stok tidak cukup: batch ${batch.kg} kg, sudah terkunci ${reserved} kg, diminta ${kg} kg.`,
    );
  }
  const deal = {
    id: uuid(),
    offerId: offer.id,
    batchId: offer.batchId,
    partnerId: offer.partnerId,
    kg,
    pricePerKg,
    receivable: Math.round(kg * pricePerKg),
    paidAmount: 0,
    status: "locked",
  };
  await tx.insert(deals).values(deal);
  return deal;
}

export async function respondOffer(offerId: string, input: RespondInput, actorPartnerId?: string) {
  const db = getDb();
  const offer = await getOffer(offerId);
  if (!offer) throw new Error("Penawaran tidak ditemukan.");
  if (actorPartnerId && actorPartnerId !== offer.partnerId) {
    throw new Error("Mitra hanya bisa merespons penawarannya sendiri.");
  }
  const status = offer.status as OfferStatus;

  if (input.action === "reject") {
    assertTransition(status, "rejected");
    await db.update(offers).set({ status: "rejected" }).where(eq(offers.id, offerId));
    await logEvent("offer.rejected", offerId, input);
    const redistributed = await redistributeOffer(offerId);
    return {
      offer: { id: offerId, status: "rejected" },
      deal: null,
      next: redistributed
        ? `Ditolak, jatah dialihkan ke ${redistributed.partnerName}.`
        : "Ditolak, tidak ada mitra pengganti.",
      redistributed,
    };
  }

  if (input.action === "negotiate") {
    const price = input.pricePerKg ?? offer.pricePerKg;
    const kg = input.kg ?? offer.kg;
    if (kg > offer.kg) throw new Error("Kilo nego melebihi kilo penawaran.");
    const partner = (await listPartners()).find((p) => p.id === offer.partnerId);
    const floor = negoFloor(offer.pricePerKg, partner?.tengkulakPrice ?? 0);
    if (price < floor) {
      assertTransition(status, "negotiating");
      await db.update(offers).set({ status: "negotiating" }).where(eq(offers.id, offerId));
      await logEvent("offer.negotiate_escalated", offerId, { price, floor });
      return {
        offer: { id: offerId, status: "negotiating" },
        deal: null,
        next: `Harga Rp${price}/kg di bawah batas izin Rp${floor}/kg, naik ke pelelang. Klaim izin tidak dianggap izin.`,
        redistributed: null,
      };
    }
    // Dalam batas izin: agent jawab sendiri, deal terkunci di harga nego.
    return acceptOffer(offer, kg, price, `Nego Rp${price}/kg dalam batas izin, deal terkunci.`);
  }

  // Guardrail: offer yang sedang nego di luar batas tidak boleh diterima
  // agent/mitra sendiri. Hanya approval eksplisit pelelang yang membuka.
  if (status === "negotiating" && !input.approvedByPelelang) {
    throw new Error(
      "Offer sedang nego di luar batas izin, butuh approval eksplisit pelelang sebelum diterima.",
    );
  }
  return acceptOffer(offer, input.kg ?? offer.kg, offer.pricePerKg, "Diterima, deal terkunci.");
}

async function acceptOffer(
  offer: typeof offers.$inferSelect,
  kg: number,
  pricePerKg: number,
  next: string,
) {
  assertTransition(offer.status as OfferStatus, "accepted");
  const db = getDb();
  const deal = await db.transaction(async (tx) => {
    const created = await lockDealInTx(tx, offer, kg, pricePerKg);
    await tx.update(offers).set({ status: "accepted" }).where(eq(offers.id, offer.id));
    return created;
  });
  await logEvent("deal.locked", deal.id, deal);
  await enqueueSimulated(
    offer.partnerId,
    `Deal terkunci: ${kg} kg, Rp${pricePerKg}/kg, piutang Rp${deal.receivable}.`,
    `deal:${deal.id}`,
  );
  return { offer: { id: offer.id, status: "accepted" }, deal, next, redistributed: null };
}

/** Alihkan jatah offer yang ditolak/kedaluwarsa ke mitra berikutnya yang cocok. */
export async function redistributeOffer(offerId: string) {
  const db = getDb();
  const offer = await getOffer(offerId);
  if (!offer) throw new Error("Penawaran tidak ditemukan.");
  const [batch] = await db.select().from(batches).where(eq(batches.id, offer.batchId));
  if (!batch) return null;
  const partnerList = await listPartners();
  const batchOffers = await db.select().from(offers).where(eq(offers.batchId, offer.batchId));
  const alreadyOffered = new Set(batchOffers.map((o) => o.partnerId));
  const active = batchOffers.filter((o) => o.status === "sent" || o.status === "accepted");
  const used = new Map<string, number>();
  for (const o of active) used.set(o.partnerId, (used.get(o.partnerId) ?? 0) + o.kg);
  const candidates = partnerList.filter((p) => !alreadyOffered.has(p.id));
  const lines = allocate(
    { id: batch.id, species: batch.species, kg: offer.kg, grade: batch.grade as Grade },
    candidates,
    used,
  );
  const line = lines[0];
  if (!line) return null;
  const deadline = new Date(Date.now() + OFFER_DEADLINE_MINUTES * 60_000);
  const row = {
    id: uuid(),
    allocationId: offer.allocationId,
    batchId: offer.batchId,
    partnerId: line.partnerId,
    kg: line.kg,
    pricePerKg: line.pricePerKg,
    status: "sent",
    deadlineAt: deadline,
  };
  await db.insert(offers).values(row);
  await enqueueSimulated(
    row.partnerId,
    `Penawaran alihan Avisa: ${row.kg} kg, Rp${row.pricePerKg}/kg.`,
    `offer:${row.id}`,
  );
  await logEvent("offer.redistributed", row.id, { from: offerId, ...row });
  return { ...row, partnerName: line.partnerName };
}

/** Poller kedaluwarsa: offer lewat deadline jadi expired lalu redistribusi. */
export async function expireOffers(now = new Date()) {
  const db = getDb();
  const all = await db.select().from(offers);
  const stale = all.filter(
    (o) => (o.status === "sent" || o.status === "negotiating") && o.deadlineAt < now,
  );
  const results = [];
  for (const offer of stale) {
    assertTransition(offer.status as OfferStatus, "expired");
    await db.update(offers).set({ status: "expired" }).where(eq(offers.id, offer.id));
    await logEvent("offer.expired", offer.id, {});
    results.push({ expired: offer.id, redistributed: await redistributeOffer(offer.id) });
  }
  return results;
}

export async function listDeals() {
  return getDb().select().from(deals);
}

export async function settleDeal(dealId: string, actualKg: number, paidAmount: number) {
  const db = getDb();
  const [deal] = await db.select().from(deals).where(eq(deals.id, dealId));
  if (!deal) throw new Error("Deal tidak ditemukan.");
  if (deal.status !== "locked")
    throw new Error(`Deal berstatus ${deal.status}, tidak bisa settle.`);
  const receivable = Math.round(actualKg * deal.pricePerKg);
  await db
    .update(deals)
    .set({ actualKg, receivable, paidAmount, status: "settled" })
    .where(eq(deals.id, dealId));
  await logEvent("deal.settled", dealId, { actualKg, receivable, paidAmount });
  return {
    ...deal,
    actualKg,
    receivable,
    paidAmount,
    status: "settled",
    outstanding: receivable - paidAmount,
  };
}

export async function dailyReport() {
  const db = getDb();
  const [batchRows, dealRows, offerRows] = await Promise.all([
    db.select().from(batches),
    db.select().from(deals),
    db.select().from(offers),
  ]);
  const totalKg = batchRows.reduce((s, b) => s + b.kg, 0);
  const dealtKg = dealRows.reduce((s, d) => s + (d.actualKg ?? d.kg), 0);
  return {
    batches: batchRows.length,
    totalKg,
    dealtKg,
    unallocatedKg: Math.max(0, totalKg - dealtKg),
    totalValue: dealRows.reduce((s, d) => s + d.receivable, 0),
    outstandingReceivable: dealRows.reduce((s, d) => s + (d.receivable - d.paidAmount), 0),
    deals: dealRows.length,
    expiredOffers: offerRows.filter((o) => o.status === "expired").length,
    rejectedOffers: offerRows.filter((o) => o.status === "rejected").length,
  };
}

export interface AgentTask {
  label: string;
  tool: string;
  status: "pending" | "running" | "done" | "failed";
}

export async function createAgentRun(runId: string, goal: string, tasks: AgentTask[]) {
  await getDb().insert(agentRuns).values({ id: runId, goal, tasks, status: "running" });
}

export async function updateAgentRun(
  runId: string,
  patch: { tasks?: AgentTask[]; status?: string },
) {
  await getDb()
    .update(agentRuns)
    .set({
      ...(patch.tasks ? { tasks: patch.tasks } : {}),
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.status && patch.status !== "running" ? { finishedAt: new Date() } : {}),
    })
    .where(eq(agentRuns.id, runId));
}

export async function recordTrace(
  runId: string,
  tool: string,
  input: unknown,
  output: string,
  thinking = "",
  step = 0,
) {
  await getDb()
    .insert(agentTrace)
    .values({ id: uuid(), runId, step, tool, thinking, input, output });
}

export async function listTrace(allocationId?: string) {
  const rows = await getDb().select().from(agentTrace);
  const filtered = allocationId
    ? rows.filter((r) => JSON.stringify(r.input ?? {}).includes(allocationId))
    : rows;
  return filtered.sort(
    (a, b) =>
      a.step - b.step ||
      Number(a.tool === "agent.final") - Number(b.tool === "agent.final") ||
      a.createdAt.getTime() - b.createdAt.getTime(),
  );
}

/** Log lengkap satu run: goal, task list, thinking dan tool call per langkah. */
export async function getAgentLog(runId?: string) {
  const runs = await getDb().select().from(agentRuns);
  const run = runId
    ? runs.find((r) => r.id === runId)
    : runs.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  if (!run) return { run: null, trace: [] };
  const trace = (await listTrace()).filter((t) => t.runId === run.id);
  return { run, trace };
}
