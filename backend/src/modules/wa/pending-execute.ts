import type { AuthActor } from "../../lib/auth-guard";
import { approveAllocation, downgradeBatch } from "../allocation/service";
import {
  cancelDeal,
  decideCancelRequest,
  decideWeighCorrection,
  executePaymentPending,
  settleDeal,
} from "../deals/service";
import { formatKg, formatRupiah } from "../offers/messages";
import { decideEscalatedOffer } from "../offers/service";
import { decideCriticalBatchAlert } from "../initiative/critical-batch";
import { decidePartnerRequest } from "../requests/service";
import { closeDay } from "../reporting/service";
import { validatePendingPayload } from "./pending-kinds";
import { finishPending, type PendingActionRecord } from "./pending-store";

export type PendingExecutionResult = { ok: true; message: string } | { ok: false; message: string };

/**
 * Jalankan satu permintaan sebagai keputusan manusia (aktor yang mengonfirmasi).
 * Penandaan status akhir ada di sini; klaim pending → consumed dilakukan pemanggil
 * (`claimPendingAction`) supaya eksekusi ganda tidak mungkin terjadi.
 */
export async function executePendingAction(
  pending: PendingActionRecord,
  actor: AuthActor,
  now: Date = new Date(),
  opts: { decision?: "accept" | "reject" } = {},
): Promise<PendingExecutionResult> {
  const ctx = { actorRole: actor.role, actorId: actor.userId };
  try {
    const p = validatePendingPayload(pending.kind, pending.payload);
    let message: string;
    switch (pending.kind) {
      case "allocation.approve": {
        const approval = await approveAllocation(String(p.allocation_id), ctx);
        message = `Rencana alokasi disetujui dan penawaran diterbitkan (${approval.offers.length} penawaran).`;
        break;
      }
      case "offer.decide": {
        // Hanya pelelang yang punya pending ini; mitra tidak pernah melihatnya.
        if (actor.role !== "pelelang") {
          throw new Error("Keputusan nego hanya bisa diambil pelelang.");
        }
        const decision = opts.decision ?? "accept";
        const outcome = await decideEscalatedOffer(String(p.offer_id), decision, ctx, {
          // Balasan pending ini adalah konfirmasi pelelangnya.
          notifyPelelang: false,
        });
        if (outcome.status === "accepted") {
          message =
            `Siap Pak/Bu, usulan ${p.partner_name} saya setujui. ` +
            `${formatKg(outcome.deal.kg)} di ${formatRupiah(outcome.deal.pricePerKg)}/kg ` +
            `sudah terkunci, piutang ${formatRupiah(outcome.deal.receivable)} tercatat. ` +
            "Mitranya sudah saya kabari juga.";
        } else if (outcome.status === "rejected") {
          message =
            `Baik Pak/Bu, usulan ${p.partner_name} di ` +
            `${formatRupiah(Number(p.price_per_kg))}/kg tidak jadi diterima. ` +
            (outcome.redistributed
              ? "Jatahnya saya tawarkan ke mitra lain, dan mitranya sudah saya kabari dengan sopan."
              : "Mitranya sudah saya kabari dengan sopan.");
        } else {
          throw new Error("Keputusan nego tidak menghasilkan deal atau penolakan.");
        }
        break;
      }
      case "request.decide": {
        if (actor.role !== "pelelang") {
          throw new Error("Keputusan permintaan mitra hanya bisa diambil pelelang.");
        }
        const decision = opts.decision ?? "accept";
        const outcome = await decidePartnerRequest(String(p.request_id), decision, now, ctx);
        message =
          outcome.status === "approved"
            ? `Siap Pak/Bu, permintaan ${p.partner_name} saya setujui. ` +
              `${p.species} grade ${p.grade} ${formatKg(outcome.request.fulfilledKg)} di ` +
              `${formatRupiah(outcome.request.pricePerKg)}/kg sudah terkunci, ` +
              `piutang ${formatRupiah(outcome.subtotal)} tercatat. Mitranya sudah saya kabari juga.`
            : `Baik Pak/Bu, permintaan ${p.partner_name} ${p.species} grade ${p.grade} ` +
              `${formatKg(Number(p.kg))} tidak jadi dipenuhi, tahanannya saya lepas. ` +
              "Mitranya sudah saya kabari dengan sopan.";
        break;
      }
      case "batch.rescue": {
        if (actor.role !== "pelelang") {
          throw new Error("Keputusan penyelamatan batch hanya bisa diambil pelelang.");
        }
        const decision = opts.decision ?? "accept";
        const outcome = await decideCriticalBatchAlert(String(p.alert_id), decision, now, ctx);
        message =
          outcome.status === "approved"
            ? `Siap Pak/Bu, pilihan penyelamatannya saya jalankan. ${p.species} ` +
              `${formatKg(outcome.kg)} di ${formatRupiah(outcome.pricePerKg)}/kg sudah saya ` +
              `tawarkan ke ${outcome.partnerName}, subtotalnya *${formatRupiah(outcome.subtotal)}*. ` +
              "Deal baru terkunci kalau mitranya menerima, nanti saya kabari lagi ya."
            : `Baik Pak/Bu, pilihan penyelamatan ${p.species} ${formatKg(outcome.kg)} ` +
              "tidak jadi dijalankan. Stoknya tidak saya tahan dan tidak saya tawarkan, " +
              "kondisi yang sama tidak akan saya ingatkan berulang.";
        break;
      }
      case "deal.settle": {
        const deal = await settleDeal(
          String(p.deal_id),
          Number(p.actual_kg),
          Number(p.paid_amount),
          ctx,
        );
        message =
          `Transaksi selesai: timbang ${formatKg(deal.actualKg ?? 0)}, tagihan ${formatRupiah(deal.receivable)}, ` +
          `dibayar ${formatRupiah(deal.paidAmount)}, sisa piutang ${formatRupiah(deal.outstanding)}.`;
        break;
      }
      case "deal.weigh": {
        if (actor.role !== "pelelang")
          throw new Error("Koreksi timbang hanya diputuskan pelelang.");
        message = await decideWeighCorrection(p, opts.decision ?? "accept", now, ctx);
        break;
      }
      case "deal.cancel.request": {
        if (actor.role !== "pelelang")
          throw new Error("Pembatalan deal hanya diputuskan pelelang.");
        message = await decideCancelRequest(p, opts.decision ?? "accept", now, ctx);
        break;
      }
      case "deal.pay": {
        if (actor.role !== "pelelang") throw new Error("Pembayaran hanya dicatat pelelang.");
        message = await executePaymentPending(p, ctx);
        break;
      }
      case "deal.cancel": {
        await cancelDeal(
          String(p.deal_id),
          typeof p.reason === "string" ? p.reason : undefined,
          ctx,
        );
        message = "Transaksi dibatalkan; stok dilepas dan piutang dinolkan.";
        break;
      }
      case "batch.downgrade": {
        const result = await downgradeBatch(String(p.batch_id), ctx);
        message = `Batch ${result.batch.species} diturunkan ke grade ${result.batch.grade}.`;
        break;
      }
      default:
        throw new Error("Jenis permintaan konfirmasi tidak dikenal.");
      case "report.closeDay": {
        const report = await closeDay(now, ctx);
        message = `Hari operasional ${report.reportDate} ditutup: ${report.batches} batch, ${report.totalKg} kg, laporan dibekukan.`;
        break;
      }
    }
    await finishPending(pending.id, { status: "consumed", result: message }, now, ["consumed"]);
    return { ok: true, message };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    await finishPending(pending.id, { status: "failed", result: reason }, now, ["consumed"]);
    if (
      pending.kind === "offer.decide" ||
      pending.kind === "request.decide" ||
      pending.kind === "batch.rescue" ||
      pending.kind === "deal.weigh" ||
      pending.kind === "deal.cancel.request"
    ) {
      return {
        ok: false,
        message:
          pending.kind === "deal.weigh" || pending.kind === "deal.cancel.request"
            ? "Maaf Pak/Bu, keputusan transaksi itu sudah tidak menunggu keputusan lagi, jadi tidak saya jalankan. Catatannya tetap seperti semula."
            : pending.kind === "request.decide"
              ? "Maaf Pak/Bu, permintaan mitra itu sudah tidak menunggu keputusan lagi, " +
                "jadi tidak saya jalankan. Kalau ada permintaan baru, saya kabari lagi ya."
              : pending.kind === "batch.rescue"
                ? "Maaf Pak/Bu, pilihan penyelamatan itu sudah tidak menunggu keputusan lagi, " +
                  "jadi tidak saya jalankan. Stoknya tidak saya tahan tanpa keputusan Bapak/Ibu."
                : "Maaf Pak/Bu, usulan nego itu sudah tidak menunggu keputusan lagi, " +
                  "jadi tidak saya jalankan. Kalau ada usulan baru, saya kabari lagi ya.",
      };
    }
    return { ok: false, message: reason };
  }
}
