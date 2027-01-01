import { createHash } from "node:crypto";
import { getDb } from "../../db/client";
import { lockBatchRow } from "../../db/repo/batches";
import { findDeals } from "../../db/repo/deals";
import { logEvent } from "../../db/repo/events";
import { findPartner, lockPartnerRows } from "../../db/repo/partners";
import {
  findActivePartnerRequests,
  findPartnerRequestForUpdate,
  replaceRequestLines,
  updatePartnerRequest,
  type PartnerRequestRecord,
} from "../../db/repo/requests";
import { findPelelangUserId, upsertRequestDecidePending } from "../../db/repo/wa";
import type { Executor } from "../../db/types";
import { PELELANG_ID } from "../../infra/whatsapp/mode";
import type { AuditContext } from "../../shared/agent";
import { NotFoundError } from "../../shared/errors";
import { newId } from "../../shared/id";
import type { Grade, Partner } from "../../shared/schemas";
import { enqueueNotification } from "../notifications/service";
import { formatKg, formatRupiah } from "../offers/messages";
import {
  EPSILON,
  REQUEST_HOLD_MINUTES,
  loadAvailability,
  selectLines,
  summarizeLines,
} from "./availability";

async function outstandingReceivable(exec: Executor, partnerId: string): Promise<number> {
  const deals = await findDeals(exec, partnerId);
  return deals
    .filter((deal) => deal.status === "locked" || deal.status === "settled")
    .reduce((sum, deal) => sum + Math.max(0, deal.receivable - deal.paidAmount), 0);
}

export interface HoldPartnerRequestResult {
  status: "hold" | "already_hold" | "insufficient" | "ambiguous" | "none";
  request: PartnerRequestRecord | null;
  message: string;
}

/** Pending keputusan pelelang + kabar mitra untuk satu tahanan permintaan. */
export async function enqueueHoldDecision(
  tx: Executor,
  held: PartnerRequestRecord,
  partner: Partner,
  now: Date,
  opts: { fromWaitlist?: boolean; mitraMessage?: string } = {},
): Promise<string> {
  const holdExpiresAt =
    held.holdExpiresAt ?? new Date(now.getTime() + REQUEST_HOLD_MINUTES * 60_000);
  const receivable = await outstandingReceivable(tx, held.partnerId);
  const summaryText =
    `Permintaan ${partner.name}: ${held.species} grade ${held.grade} ${formatKg(held.fulfilledKg)} ` +
    `di ${formatRupiah(held.pricePerKg)}/kg, subtotal ${formatRupiah(held.subtotal)}`;
  await upsertRequestDecidePending(tx, {
    actorId: (await findPelelangUserId(tx)) ?? "wa-pelelang",
    requestId: held.id,
    partnerId: held.partnerId,
    partnerName: partner.name,
    species: held.species,
    grade: held.grade,
    kg: held.fulfilledKg,
    pricePerKg: held.pricePerKg,
    subtotal: held.subtotal,
    summary: summaryText,
    expiresAt: holdExpiresAt,
    now,
  });
  const floorText = held.belowFloor
    ? ` Harga usulan ini di bawah kisaran yang biasa saya setujui sendiri, jadi belum saya jawab setuju.`
    : "";
  const receivableText =
    receivable > 0 ? ` Piutang mitra saat ini ${formatRupiah(receivable)}.` : "";
  const waitlistText = opts.fromWaitlist ? " Ini dari antrean tunggu mitra." : "";
  await enqueueNotification(tx, {
    partnerId: PELELANG_ID,
    text:
      `Untuk Bapak/Ibu pelelang: ${partner.name} meminta ${held.species} grade ${held.grade} ` +
      `${formatKg(held.fulfilledKg)} di ${formatRupiah(held.pricePerKg)}/kg, ` +
      `subtotalnya *${formatRupiah(held.subtotal)}*.${waitlistText}${floorText}${receivableText} ` +
      `Jatahnya saya tahan ${REQUEST_HOLD_MINUTES} menit. Balas YA kalau Bapak/Ibu setujui, atau TIDAK kalau belum bisa ya.`,
    dedupeKey: `request-decide:${held.id}`,
  });
  const mitraMessage =
    opts.mitraMessage ??
    `Siap Pak/Bu, ${held.species} grade ${held.grade} ${formatKg(held.fulfilledKg)} ` +
      `di ${formatRupiah(held.pricePerKg)}/kg sudah saya tahan ${REQUEST_HOLD_MINUTES} menit, ` +
      `subtotalnya *${formatRupiah(held.subtotal)}*. Saya tanyakan dulu ke pelelangnya ya, ` +
      "nanti saya kabari begitu ada keputusan.";
  await enqueueNotification(tx, {
    partnerId: held.partnerId,
    text: mitraMessage,
    dedupeKey: `request-hold-mitra:${held.id}`,
  });
  return mitraMessage;
}

export function stockSignature(
  lines: Array<{ batchId: string; kg: number; pricePerKg?: number }>,
): string {
  const raw = lines
    .map((line) => `${line.batchId}:${line.kg}:${line.pricePerKg ?? ""}`)
    .sort()
    .join("|");
  return createHash("sha256").update(raw).digest("hex").slice(0, 32);
}

/** Balasan AMBIL mitra: tahan stok dan kirim satu keputusan ke pelelang. */
export async function holdActivePartnerRequest(
  partnerId: string,
  now: Date = new Date(),
  ctx?: AuditContext,
): Promise<HoldPartnerRequestResult> {
  return getDb().transaction(async (tx) => {
    await lockPartnerRows(tx);
    const actives = (await findActivePartnerRequests(tx, partnerId, now)).filter(
      (row) => row.fulfilledKg > EPSILON,
    );
    // AMBIL polos hanya aman bila targetnya tunggal. Hold lama plus quote
    // baru/tawaran sebagian harus diklarifikasi, bukan ditebak yang terbaru.
    const actionable = actives.filter((row) => row.status === "quoted");
    if (actionable.length > 1 || (actionable.length === 1 && actives.length > 1)) {
      const list = actives
        .map((row) => `${row.species} grade ${row.grade} ${formatKg(row.fulfilledKg)}`)
        .join(", ");
      return {
        status: "ambiguous" as const,
        request: null,
        message:
          `Pak/Bu, ada lebih dari satu penawaran aktif: ${list}. ` +
          "Sebutkan ikan yang mau diambil ya, supaya saya tidak salah tahan.",
      };
    }
    const active = actives[0] ?? null;
    if (!active || active.fulfilledKg <= EPSILON) {
      return {
        status: "none" as const,
        request: null,
        message:
          "Maaf Pak/Bu, belum ada penawaran permintaan yang aktif untuk ditahan. " +
          "Sebutkan ikan dan kilonya ya, nanti saya carikan dulu.",
      };
    }
    const request = await findPartnerRequestForUpdate(tx, active.id);
    if (!request) throw new NotFoundError("Permintaan tidak ditemukan.", "REQUEST_NOT_FOUND");
    if (request.status === "hold") {
      return {
        status: "already_hold" as const,
        request,
        message:
          `Siap Pak/Bu, ${request.species} grade ${request.grade} ${formatKg(request.fulfilledKg)} ` +
          "sudah saya tahan dan sedang menunggu keputusan pelelang. Nanti saya kabari begitu ada jawaban ya.",
      };
    }
    if (request.quoteExpiresAt <= now) {
      await updatePartnerRequest(tx, request.id, { status: "expired", decidedAt: now }, now);
      return {
        status: "none" as const,
        request,
        message:
          "Maaf Pak/Bu, penawaran tadi sudah lewat waktunya. Sebutkan lagi ikan dan kilonya ya, saya cekkan yang terbaru.",
      };
    }

    // Tawaran sebagian dari antrean sudah menahan stoknya. AMBIL mitra
    // mengubahnya jadi tahanan menunggu keputusan pelelang, sisa antrean
    // tetap tercatat sampai deal sebagian ini diputuskan.
    if (request.source === "waitlist_partial") {
      const partner = await findPartner(tx, partnerId);
      if (!partner) throw new NotFoundError("Mitra tidak ditemukan.", "PARTNER_NOT_FOUND");
      const holdExpiresAt = new Date(now.getTime() + REQUEST_HOLD_MINUTES * 60_000);
      await updatePartnerRequest(tx, request.id, { status: "hold", holdExpiresAt }, now);
      const held: PartnerRequestRecord = {
        ...request,
        status: "hold",
        holdExpiresAt,
        updatedAt: now,
      };
      const mitraMessage = await enqueueHoldDecision(tx, held, partner, now, {
        fromWaitlist: true,
      });
      await logEvent(tx, "partner_request.hold", held.id, held, ctx);
      return { status: "hold" as const, request: held, message: mitraMessage };
    }

    const availability = await loadAvailability(tx, partnerId, now);
    const lines = selectLines(
      availability,
      request.species,
      request.grade as Grade,
      request.fulfilledKg,
      request.proposedPricePerKg ?? undefined,
      now,
    );
    const summary = summarizeLines(lines);
    if (summary.kg + EPSILON < request.fulfilledKg) {
      return {
        status: "insufficient" as const,
        request,
        message:
          `Maaf Pak/Bu, jatah ${request.species} grade ${request.grade} yang masih bisa saya tahan ` +
          `sekarang tinggal ${formatKg(summary.kg)}, jadi belum saya kunci supaya tidak dobel. ` +
          "Kalau mau jumlah itu, sebutkan lagi ya, saya buatkan penawaran barunya.",
      };
    }
    for (const line of lines) await lockBatchRow(tx, line.batch.id);
    const belowFloor =
      request.proposedPricePerKg !== null &&
      lines.some((line) => request.proposedPricePerKg! < line.floor);
    const holdExpiresAt = new Date(now.getTime() + REQUEST_HOLD_MINUTES * 60_000);
    await replaceRequestLines(
      tx,
      request.id,
      lines.map((line) => ({
        id: newId(),
        batchId: line.batch.id,
        kg: line.kg,
        pricePerKg: line.pricePerKg,
      })),
    );
    await updatePartnerRequest(
      tx,
      request.id,
      {
        status: "hold",
        fulfilledKg: summary.kg,
        pricePerKg: summary.pricePerKg,
        subtotal: summary.subtotal,
        belowFloor,
        holdExpiresAt,
      },
      now,
    );
    const held: PartnerRequestRecord = {
      ...request,
      status: "hold",
      fulfilledKg: summary.kg,
      pricePerKg: summary.pricePerKg,
      subtotal: summary.subtotal,
      belowFloor,
      holdExpiresAt,
      updatedAt: now,
    };
    const mitraMessage = await enqueueHoldDecision(tx, held, availability.partner, now);
    await logEvent(tx, "partner_request.hold", held.id, held, ctx);
    return { status: "hold" as const, request: held, message: mitraMessage };
  });
}
