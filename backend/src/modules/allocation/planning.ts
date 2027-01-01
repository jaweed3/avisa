import { getDb } from "../../db/client";
import {
  insertAllocation,
  insertAllocationLines,
  sumCommittedKgByBatch,
} from "../../db/repo/allocations";
import { findBatchesByIds } from "../../db/repo/batches";
import { logEvent } from "../../db/repo/events";
import type { NewAllocationLineRow } from "../../db/repo/allocations";
import { lockPartnerRows } from "../../db/repo/partners";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import type { AuditContext } from "../../shared/agent";
import { NotFoundError } from "../../shared/errors";
import { newId } from "../../shared/id";
import { buildCandidates, supplyBatchOf } from "../demand/service";
import { enqueueNotification } from "../notifications/service";
import { usedPartnerCapacity } from "../partners/capacity";
import { unreadyPartnerIds } from "../partners/wa-readiness";
import { allocate, type AllocationLineDraft } from "./allocate";
import { byUrgency, remainingMinutes, urgency } from "./freshness";
import { allocationReadyMessage, type AllocationReadyLine } from "./messages";

export interface AllocationPlan {
  id: string;
  status: "draft";
  items: AllocationLineDraft[];
}

function toLineRow(allocationId: string, line: AllocationLineDraft): NewAllocationLineRow {
  return {
    id: newId(),
    allocationId,
    batchId: line.batchId,
    partnerId: line.partnerId,
    kg: line.kg,
    pricePerKg: line.pricePerKg,
    yesterdayPrice: line.yesterdayPrice,
    tengkulakPrice: line.tengkulakPrice,
    reason: line.reason,
  };
}

export async function planAllocation(
  batchIds: string[],
  ctx?: AuditContext,
): Promise<AllocationPlan> {
  return getDb().transaction(async (tx) => {
    // Mutex kapasitas dulu: draft, offer aktif, dan deal hari ini ikut dihitung,
    // bukan cuma baris di rencana ini.
    await lockPartnerRows(tx);
    const batchRows = await findBatchesByIds(tx, batchIds);
    if (batchRows.length !== batchIds.length) {
      throw new NotFoundError("Ada batch_id yang tidak ditemukan.", "BATCH_NOT_FOUND");
    }
    const used = await usedPartnerCapacity(tx);
    const committed = await sumCommittedKgByBatch(
      tx,
      batchRows.map((batch) => batch.id),
    );
    const now = new Date();
    const lines: AllocationLineDraft[] = [];
    const messageLines: AllocationReadyLine[] = [];
    // Batch yang paling cepat turun mutu dikerjakan lebih dulu supaya mitra
    // terbatas jatuh ke batch paling mendesak, bukan urutan input. Batch
    // expired tidak ikut dialokasikan.
    // Mode baileys: mitra yang nomor WhatsApp-nya belum siap tidak ikut direncanakan,
    // supaya rencana yang keluar dari sini memang bisa di-approve.
    const unready = await unreadyPartnerIds(tx);
    const eligible = batchRows.filter((batch) => batch.status !== "expired");
    for (const batch of byUrgency(eligible, now)) {
      const remaining = Math.max(0, batch.kg - (committed.get(batch.id) ?? 0));
      if (remaining <= 0) continue;
      const supply = { ...supplyBatchOf(batch), kg: remaining };
      const candidates = await buildCandidates(tx, supply, {
        usedCapacity: used,
        boundPartnerId: batch.boundPartnerId,
        excludePartnerIds: unready,
      });
      const batchLines = allocate(supply, candidates).map((line) => ({
        ...line,
        reason: `${line.reason} Kesegaran: ${urgency(batch, now)} (sisa ${remainingMinutes(batch, now)} menit).`,
      }));
      // Batch berikutnya dalam rencana yang sama ikut melihat kg yang baru dipakai.
      for (const line of batchLines) {
        used.set(line.partnerId, (used.get(line.partnerId) ?? 0) + line.kg);
      }
      for (const line of batchLines) {
        messageLines.push({
          partnerName: line.partnerName,
          species: batch.species,
          grade: batch.grade,
          kg: line.kg,
          pricePerKg: line.pricePerKg,
        });
      }
      lines.push(...batchLines);
    }
    // Rencana kosong tetap disimpan supaya pelelang lihat tidak ada mitra cocok;
    // sisa kg batch yang belum teralokasi tetap terlihat di supply.list.
    const allocationId = newId();
    await insertAllocation(tx, { id: allocationId, status: "draft" });
    await insertAllocationLines(
      tx,
      lines.map((line) => toLineRow(allocationId, line)),
    );
    await logEvent(tx, "allocation.planned", allocationId, { lines }, ctx);
    // Communicate: pelelang hanya dikabari hal yang butuh keputusannya. Rencana
    // draft butuh approval gate, jadi pelelang harus tahu ada yang menunggu.
    await enqueueNotification(tx, {
      partnerId: PELELANG_ID,
      text: allocationReadyMessage({
        allocationId,
        totalKg: lines.reduce((sum, line) => sum + line.kg, 0),
        lines: messageLines,
      }),
      dedupeKey: `allocation-planned:${allocationId}`,
    });
    return { id: allocationId, status: "draft" as const, items: lines };
  });
}
