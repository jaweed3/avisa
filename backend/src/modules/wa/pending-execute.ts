import { getDb } from "../../db/client";
import type { AuthActor } from "../../lib/auth-guard";
import { approveAllocation, downgradeBatch } from "../allocation/service";
import { cancelDeal, payDealOutstanding, settleDeal } from "../deals/service";
import { enqueueNotification } from "../notifications/service";
import { formatKg, formatRupiah, negoDecisionRejectedMessage } from "../offers/messages";
import { decideEscalatedOffer } from "../offers/service";
import { decideCriticalBatchAlert } from "../initiative/critical-batch";
import { decidePartnerRequest } from "../requests/service";
import { closeDay } from "../reporting/service";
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
  const p = pending.payload;
  try {
    let message: string;
    switch (pending.kind) {
      case "allocation.approve": {
        const approval = await approveAllocation(String(p.allocation_id), ctx);
        message = `Alokasi ${approval.id} disetujui dan penawaran diterbitkan (${approval.offers.length} penawaran).`;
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
          await enqueueNotification(getDb(), {
            partnerId: String(p.partner_id),
            text: negoDecisionRejectedMessage({
              pricePerKg: Number(p.price_per_kg),
              redistributed: outcome.redistributed !== null,
            }),
            dedupeKey: `nego-decision-reject:${p.offer_id}`,
          });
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
        message = `Deal ${deal.id} selesai: timbang ${deal.actualKg} kg, tagihan Rp${deal.receivable}, dibayar Rp${deal.paidAmount}, sisa piutang Rp${deal.outstanding}.`;
        break;
      }
      case "deal.pay": {
        const deal = await payDealOutstanding(String(p.deal_id), Number(p.amount), ctx);
        message = `Pelunasan Rp${p.amount} dicatat untuk deal ${deal.id}; sisa piutang Rp${deal.outstanding}.`;
        break;
      }
      case "deal.cancel": {
        const deal = await cancelDeal(
          String(p.deal_id),
          typeof p.reason === "string" ? p.reason : undefined,
          ctx,
        );
        message = `Deal ${deal.id} dibatalkan; stok dilepas dan piutang dinolkan.`;
        break;
      }
      case "batch.downgrade": {
        const result = await downgradeBatch(String(p.batch_id), ctx);
        message = `Batch ${result.batch.id} diturunkan ke grade ${result.batch.grade}.`;
        break;
      }
      case "report.closeDay": {
        const report = await closeDay(now, ctx);
        message = `Hari operasional ${report.reportDate} ditutup: ${report.batches} batch, ${report.totalKg} kg, laporan dibekukan.`;
        break;
      }
    }
    await finishPending(pending.id, { status: "consumed", result: message }, now);
    return { ok: true, message };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    await finishPending(pending.id, { status: "failed", result: reason }, now);
    if (
      pending.kind === "offer.decide" ||
      pending.kind === "request.decide" ||
      pending.kind === "batch.rescue"
    ) {
      return {
        ok: false,
        message:
          pending.kind === "request.decide"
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
