import { getDb } from "../../db/client";
import { findBatch } from "../../db/repo/batches";
import { findDeal } from "../../db/repo/deals";
import { getAllocation } from "../allocation/service";
import { formatKg, formatRupiah } from "../offers/messages";
import type { PendingKind } from "./pending-kinds";

/** Batas kolom summary (VARCHAR(500)). */
const SUMMARY_MAX_CHARS = 480;

export function clampSummary(text: string): string {
  return text.length <= SUMMARY_MAX_CHARS ? text : `${text.slice(0, SUMMARY_MAX_CHARS - 3)}...`;
}

/** Ringkasan bahasa manusia yang dikirim ke pengguna saat meminta konfirmasi. */
export async function summarizePendingAction(
  kind: PendingKind,
  payload: Record<string, unknown>,
): Promise<string> {
  const db = getDb();
  if (kind === "allocation.approve") {
    const allocation = await getAllocation(String(payload.allocation_id));
    if (!allocation) return "Setujui rencana alokasi yang menunggu.";
    const shown = allocation.items
      .slice(0, 3)
      .map(
        (line) => `${line.partnerName} ${formatKg(line.kg)} di ${formatRupiah(line.pricePerKg)}/kg`,
      );
    const rest = allocation.items.length - shown.length;
    const lines = shown.join(", ") + (rest > 0 ? `, dan ${rest} baris lain` : "");
    const totalKg = allocation.items.reduce((sum, line) => sum + line.kg, 0);
    return `Setujui rencana alokasi ${formatKg(totalKg)} (${lines || "tanpa baris"}) lalu terbitkan penawarannya`;
  }
  if (kind === "offer.decide") {
    return (
      `Usulan nego ${payload.partner_name} ${formatKg(Number(payload.kg))} ` +
      `di ${formatRupiah(Number(payload.price_per_kg))}/kg`
    );
  }
  if (kind === "request.decide") {
    return (
      `Permintaan ${payload.partner_name}: ${payload.species} grade ${payload.grade} ` +
      `${formatKg(Number(payload.kg))} di ${formatRupiah(Number(payload.price_per_kg))}/kg, ` +
      `subtotal ${formatRupiah(Number(payload.subtotal))}`
    );
  }
  if (kind === "deal.settle") {
    return `Selesaikan transaksi: timbang aktual ${formatKg(Number(payload.actual_kg))}, dibayar ${formatRupiah(Number(payload.paid_amount))}`;
  }
  if (kind === "deal.weigh") {
    return `Koreksi timbang ${payload.partner_name}: ${payload.species} grade ${payload.grade} dari ${formatKg(Number(payload.old_kg))} menjadi ${formatKg(Number(payload.actual_kg))}, subtotal ${formatRupiah(Number(payload.receivable))}`;
  }
  if (kind === "deal.cancel.request") {
    return `Batalkan transaksi ${payload.partner_name}: ${payload.species} grade ${payload.grade} ${formatKg(Number(payload.kg))}, piutang ${formatRupiah(Number(payload.receivable))}`;
  }
  if (kind === "deal.pay") {
    return `Catat pembayaran ${payload.partner_name ?? "mitra"} ${formatRupiah(Number(payload.amount))}`;
  }
  if (kind === "deal.cancel") {
    const deal = await findDeal(db, String(payload.deal_id));
    const extra = deal ? ` ${formatKg(deal.kg)} di ${formatRupiah(deal.pricePerKg)}/kg` : "";
    return `Batalkan transaksi${extra}${payload.reason ? `, alasan: ${payload.reason}` : ""}`;
  }
  if (kind === "batch.rescue") {
    return (
      `Selamatkan ${payload.species} grade ${payload.grade} ${formatKg(Number(payload.kg))} ` +
      `ke ${payload.partner_name} di ${formatRupiah(Number(payload.price_per_kg))}/kg, ` +
      `subtotal ${formatRupiah(Number(payload.subtotal))}` +
      (payload.downgrade ? ", termasuk turun grade ke B" : "")
    );
  }
  if (kind === "batch.downgrade") {
    const batch = await findBatch(db, String(payload.batch_id));
    const extra = batch ? ` ${batch.species} ${formatKg(batch.kg)} grade ${batch.grade}` : "";
    return `Turunkan grade batch${extra} menjadi grade B`;
  }
  return "Tutup hari operasional dan bekukan laporan hari ini";
}
