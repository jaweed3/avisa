import { env } from "../../config/env";
import { getDb } from "../../db/client";
import { findBatchesByIds } from "../../db/repo/batches";
import { findDeals } from "../../db/repo/deals";
import { findEventsByEntityIds } from "../../db/repo/events";
import type { DealRecord } from "../../db/repo/mappers";
import { findPartner, findPartners } from "../../db/repo/partners";
import { ValidationError } from "../../shared/errors";
import { formatKg, formatRupiah } from "../offers/messages";
import { overdueDaysOf, outstandingOf, receivablesByPartner } from "./aging";

export interface ReceivableItem {
  partner_name: string;
  species: string;
  grade: string;
  kg: number;
  actual_kg: number | null;
  price_per_kg: number;
  receivable: number;
  paid_amount: number;
  outstanding: number;
  overdue_days: number;
  created_at: string;
}

export interface ReceivablePartnerSummary {
  partner_name: string;
  total_outstanding: number;
  overdue_amount: number;
  overdue_days: number;
  open_deals: number;
}

export interface PartnerReliability {
  partner_name: string;
  cancelled_deals: number;
  weigh_corrections: number;
  overdue_deals: number;
  overdue_amount: number;
  message: string;
}

export interface ReceivablesResult {
  message: string;
  total_outstanding: number;
  items: ReceivableItem[];
  partners: ReceivablePartnerSummary[];
  reliability?: PartnerReliability;
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function dateLabel(date: Date): string {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

async function reliabilityFor(
  partnerId: string,
  partnerName: string,
  deals: DealRecord[],
  now: Date,
): Promise<PartnerReliability> {
  const own = deals.filter((deal) => deal.partnerId === partnerId);
  const events = await findEventsByEntityIds(
    getDb(),
    own.map((deal) => deal.id),
  );
  const weighCorrections = events.filter((event) => {
    if (event.type === "deal.weigh_corrected") return true;
    if (event.type !== "deal.settled" || !event.payload || typeof event.payload !== "object") {
      return false;
    }
    const payload = event.payload as Record<string, unknown>;
    return Number(payload.oldKg) !== Number(payload.actualKg);
  }).length;
  const cancelled = own.filter((deal) => deal.status === "cancelled").length;
  const overdue = own.filter((deal) => overdueDaysOf(deal, now, env.DEAL_OVERDUE_DAYS) > 0);
  const overdueAmount = overdue.reduce((sum, deal) => sum + outstandingOf(deal), 0);
  const parts = [
    `${cancelled} transaksi batal`,
    `${weighCorrections} koreksi timbang`,
    overdue.length > 0
      ? `${overdue.length} transaksi lewat tempo senilai ${formatRupiah(overdueAmount)}`
      : "tidak ada transaksi lewat tempo saat ini",
  ];
  return {
    partner_name: partnerName,
    cancelled_deals: cancelled,
    weigh_corrections: weighCorrections,
    overdue_deals: overdue.length,
    overdue_amount: overdueAmount,
    message: `Catatan ${partnerName}: ${parts.join(", ")}.`,
  };
}

/** Piutang per peran. Mitra selalu dipaksa ke partnerId miliknya. */
export async function listReceivables(
  actor: { role: "pelelang" | "mitra"; partnerId: string | null },
  partnerName?: string,
  now: Date = new Date(),
): Promise<ReceivablesResult> {
  const db = getDb();
  const partners = await findPartners(db);
  const partnerById = new Map(partners.map((partner) => [partner.id, partner]));
  let scopedPartnerId: string | undefined;
  if (actor.role === "mitra") {
    if (!actor.partnerId)
      throw new ValidationError("Akun mitra belum terhubung.", "VALIDATION_ERROR");
    scopedPartnerId = actor.partnerId;
  } else if (partnerName?.trim()) {
    const wanted = normalize(partnerName);
    const matches = partners.filter((partner) => {
      const name = normalize(partner.name);
      return name === wanted || name.includes(wanted) || wanted.includes(name);
    });
    if (matches.length !== 1) {
      throw new ValidationError(
        matches.length === 0
          ? "Mitra dengan nama itu tidak ditemukan. Sebutkan nama mitranya lebih lengkap ya."
          : "Nama mitra itu cocok ke beberapa mitra. Sebutkan nama lengkapnya ya.",
        "VALIDATION_ERROR",
      );
    }
    scopedPartnerId = matches[0]?.id;
  }

  const allDeals = await findDeals(db);
  const scopedDeals = scopedPartnerId
    ? allDeals.filter((deal) => deal.partnerId === scopedPartnerId)
    : allDeals;
  const open = scopedDeals
    .filter((deal) => outstandingOf(deal) > 0)
    .sort((a, b) => {
      const overdue =
        overdueDaysOf(b, now, env.DEAL_OVERDUE_DAYS) - overdueDaysOf(a, now, env.DEAL_OVERDUE_DAYS);
      return overdue || a.createdAt.getTime() - b.createdAt.getTime();
    });
  const batches = await findBatchesByIds(db, [...new Set(open.map((deal) => deal.batchId))]);
  const batchById = new Map(batches.map((batch) => [batch.id, batch]));
  const items: ReceivableItem[] = open.map((deal) => {
    const batch = batchById.get(deal.batchId);
    return {
      partner_name: partnerById.get(deal.partnerId)?.name ?? "Mitra",
      species: batch?.species ?? "ikan",
      grade: batch?.grade ?? "-",
      kg: deal.kg,
      actual_kg: deal.actualKg,
      price_per_kg: deal.pricePerKg,
      receivable: deal.receivable,
      paid_amount: deal.paidAmount,
      outstanding: outstandingOf(deal),
      overdue_days: overdueDaysOf(deal, now, env.DEAL_OVERDUE_DAYS),
      created_at: deal.createdAt.toISOString(),
    };
  });
  const total = items.reduce((sum, item) => sum + item.outstanding, 0);
  const partnerRows = receivablesByPartner(
    scopedDeals,
    new Map(partners.map((partner) => [partner.id, partner.name])),
    now,
    env.DEAL_OVERDUE_DAYS,
  )
    .filter((row) => row.outstanding > 0)
    .sort(
      (a, b) =>
        b.overdueDays - a.overdueDays ||
        b.overdueAmount - a.overdueAmount ||
        b.outstanding - a.outstanding,
    );
  const summaries = partnerRows.map((row) => ({
    partner_name: row.partnerName,
    total_outstanding: row.outstanding,
    overdue_amount: row.overdueAmount,
    overdue_days: row.overdueDays,
    open_deals: row.openDeals,
  }));

  let reliability: PartnerReliability | undefined;
  if (actor.role === "pelelang" && scopedPartnerId) {
    const partner = partnerById.get(scopedPartnerId) ?? (await findPartner(db, scopedPartnerId));
    if (partner) reliability = await reliabilityFor(scopedPartnerId, partner.name, allDeals, now);
  }

  let message: string;
  if (actor.role === "mitra") {
    if (items.length === 0) {
      message =
        "Siap Pak/Bu, catatan utang Bapak/Ibu sudah lunas, tidak ada sisa yang perlu dibayar.";
    } else {
      const lines = items.map((item, index) => {
        const kg = item.actual_kg ?? item.kg;
        const paid =
          item.paid_amount > 0 ? `, sudah dibayar ${formatRupiah(item.paid_amount)}` : "";
        const overdue = item.overdue_days > 0 ? `, lewat tempo ${item.overdue_days} hari` : "";
        return `${index + 1}. ${dateLabel(new Date(item.created_at))}, ${item.species} grade ${item.grade} ${formatKg(kg)} di ${formatRupiah(item.price_per_kg)}/kg, subtotal ${formatRupiah(item.receivable)}${paid}, sisa *${formatRupiah(item.outstanding)}*${overdue}.`;
      });
      message =
        `Siap Pak/Bu, sisa utang Bapak/Ibu totalnya *${formatRupiah(total)}*:\n` +
        lines.join("\n") +
        "\nKalau ada pembayaran yang belum tercatat, kabari saya ya supaya saya sesuaikan.";
    }
  } else if (scopedPartnerId) {
    const name = partnerById.get(scopedPartnerId)?.name ?? "mitra itu";
    message =
      items.length === 0
        ? `Siap Pak/Bu, ${name} tidak punya sisa piutang.`
        : `Siap Pak/Bu, sisa piutang ${name} *${formatRupiah(total)}* dari ${items.length} transaksi:\n` +
          items
            .map(
              (item, index) =>
                `${index + 1}. ${dateLabel(new Date(item.created_at))}, ${item.species} grade ${item.grade} ${formatKg(item.actual_kg ?? item.kg)} di ${formatRupiah(item.price_per_kg)}/kg, sudah dibayar ${formatRupiah(item.paid_amount)}, sisa *${formatRupiah(item.outstanding)}*${item.overdue_days > 0 ? `, lewat tempo ${item.overdue_days} hari` : ""}.`,
            )
            .join("\n");
    if (reliability) message += `\n${reliability.message}`;
  } else if (summaries.length === 0) {
    message = "Siap Pak/Bu, saat ini tidak ada mitra yang punya sisa piutang.";
  } else {
    message =
      `Siap Pak/Bu, total piutang yang belum lunas *${formatRupiah(total)}*:\n` +
      summaries
        .map(
          (row, index) =>
            `${index + 1}. ${row.partner_name}: sisa *${formatRupiah(row.total_outstanding)}* dari ${row.open_deals} transaksi${row.overdue_days > 0 ? `, lewat tempo ${row.overdue_days} hari senilai ${formatRupiah(row.overdue_amount)}` : ""}.`,
        )
        .join("\n");
  }

  return {
    message,
    total_outstanding: total,
    items,
    partners: summaries,
    ...(reliability ? { reliability } : {}),
  };
}
