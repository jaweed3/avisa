import { getDb } from "../../db/client";
import { findDeal } from "../../db/repo/deals";
import { logEvent } from "../../db/repo/events";
import { findPartner } from "../../db/repo/partners";
import type { AuditContext } from "../../shared/agent";
import { ValidationError } from "../../shared/errors";
import { enqueueNotification } from "../notifications/service";
import { formatKg, formatRupiah } from "../offers/messages";
import { cancelDeal, recordPartnerPayment, settleDeal } from "./lifecycle";
import { dealCancelRejectedPartnerMessage } from "./messages";
import { EPSILON } from "./adjustment-resolve";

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
