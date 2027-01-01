import { subtotalKg } from "../../shared/money";
import { findBatch, lockBatchRow } from "../../db/repo/batches";
import { findLockedDealsByBatch, insertDeal, type NewDealRow } from "../../db/repo/deals";
import type { OfferRecord } from "../../db/repo/mappers";
import type { Executor } from "../../db/types";
import { ConflictError, NotFoundError } from "../../shared/errors";
import { newId } from "../../shared/id";

const STOCK_EPSILON = 1e-9;
const DEFAULT_PICKUP_LOCATION = "Dermaga TPI · Loket Penimbangan 1";
const TICKET_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateTicketCode(): string {
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += TICKET_CHARS[Math.floor(Math.random() * TICKET_CHARS.length)] ?? "X";
  }
  return `AVS-${code}`;
}

/** Batas aman pelepasan reservasi deal per putaran scheduler. */

export interface ReserveStockInput {
  offer: OfferRecord;
  kg: number;
  pricePerKg: number;
}

/**
 * Reservasi stok di dalam transaksi pemanggil: kunci baris batch, hitung deal
 * terkunci, tolak kalau melebihi stok. Keputusan database, bukan LLM.
 */
export async function reserveStock(exec: Executor, input: ReserveStockInput): Promise<NewDealRow> {
  const { offer, kg, pricePerKg } = input;
  await lockBatchRow(exec, offer.batchId);
  const batch = await findBatch(exec, offer.batchId);
  if (!batch) throw new NotFoundError("Batch tidak ditemukan.", "BATCH_NOT_FOUND");
  const locked = await findLockedDealsByBatch(exec, offer.batchId);
  const reserved = locked.reduce((sum, d) => sum + d.kg, 0);
  if (reserved + kg > batch.kg + STOCK_EPSILON) {
    throw new ConflictError(
      `Stok tidak cukup: batch ${batch.kg} kg, sudah terkunci ${reserved} kg, diminta ${kg} kg.`,
      "INSUFFICIENT_STOCK",
    );
  }
  const row: NewDealRow = {
    id: newId(),
    offerId: offer.id,
    batchId: offer.batchId,
    partnerId: offer.partnerId,
    kg,
    pricePerKg,
    receivable: subtotalKg(kg, pricePerKg),
    paidAmount: 0,
    ticketCode: generateTicketCode(),
    pickupLocation: DEFAULT_PICKUP_LOCATION,
    pickupDeadlineAt: new Date(Date.now() + 120 * 60_000),
    status: "locked",
  };
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await insertDeal(exec, row);
    } catch (err) {
      const code =
        (err as { code?: string; cause?: { code?: string } }).code ??
        (err as { cause?: { code?: string } }).cause?.code;
      if (code === "ER_DUP_ENTRY" && attempt < 4) {
        row.ticketCode = generateTicketCode();
        continue;
      }
      throw err;
    }
  }
  return row;
}
