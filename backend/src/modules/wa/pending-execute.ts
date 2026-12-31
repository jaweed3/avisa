import type { AuthActor } from "../../lib/auth-guard";
import { approveAllocation, downgradeBatch } from "../allocation/service";
import { cancelDeal, payDealOutstanding, settleDeal } from "../deals/service";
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
    return { ok: false, message: reason };
  }
}
