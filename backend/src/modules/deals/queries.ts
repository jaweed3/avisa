import { env } from "../../config/env";
import { getDb } from "../../db/client";
import { findDeals } from "../../db/repo/deals";
import type { DealRecord } from "../../db/repo/mappers";
import { overdueDaysOf, outstandingOf, paymentStatusOf, type DealPaymentStatus } from "./aging";

/** Deal + status pembayaran turunan: siapa sudah bayar dan siapa menunggak. */
export type DealView = DealRecord & {
  outstanding: number;
  overdueDays: number;
  paymentStatus: DealPaymentStatus;
};

export async function listDeals(partnerId?: string, now: Date = new Date()): Promise<DealView[]> {
  const rows = await findDeals(getDb(), partnerId);
  return rows.map((deal) => ({
    ...deal,
    outstanding: outstandingOf(deal),
    overdueDays: overdueDaysOf(deal, now, env.DEAL_OVERDUE_DAYS),
    paymentStatus: paymentStatusOf(deal, now, env.DEAL_OVERDUE_DAYS),
  }));
}
