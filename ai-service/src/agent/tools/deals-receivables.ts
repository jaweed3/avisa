import { z } from "zod";

/**
 * Bentuk respons piutang backend dan cara merangkumnya untuk model.
 * Dipisah dari definisi tool supaya deals.ts fokus ke registry tool;
 * field yang tidak dipakai tidak diwajibkan (passthrough).
 */

const receivableItemSchema = z
  .object({
    partner_name: z.string().optional(),
    species: z.string().optional(),
    grade: z.string().nullable().optional(),
    kg: z.number().optional(),
    actual_kg: z.number().nullable().optional(),
    price_per_kg: z.number().optional(),
    receivable: z.number().optional(),
    paid_amount: z.number().optional(),
    outstanding: z.number().optional(),
    overdue_days: z.number().optional(),
    created_at: z.string().optional(),
  })
  .passthrough();

export const receivablesResponseSchema = z
  .object({
    message: z.string().optional(),
    total_outstanding: z.number().optional(),
    items: z.array(receivableItemSchema).optional(),
    partners: z.array(z.object({}).passthrough()).optional(),
    reliability: z.object({ message: z.string().optional() }).passthrough().optional(),
  })
  .passthrough();

type ReceivableItem = z.infer<typeof receivableItemSchema>;

function formatRupiah(value: number): string {
  return `Rp${Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

function formatKg(value: number): string {
  return `${Number.isInteger(value) ? value : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")} kg`;
}

/**
 * Ringkasan cadangan bila backend tidak mengirim message. Hanya memakai
 * field aman dari items: tanpa id, status Inggris, batas harga internal,
 * atau mitra di luar yang dikembalikan backend untuk peran pemanggil.
 */
function summarizeReceivables(
  items: ReceivableItem[],
  totalOutstanding: number | undefined,
): string {
  const lines: string[] = [];
  if (totalOutstanding !== undefined) {
    lines.push(`Total piutang belum lunas ${formatRupiah(totalOutstanding)}.`);
  }
  if (items.length === 0) {
    if (lines.length === 0) lines.push("Tidak ada piutang yang belum lunas.");
    return lines.join("\n");
  }
  for (const item of items) {
    const parts: string[] = [];
    const fish = [item.species, item.grade ? `grade ${item.grade}` : null]
      .filter(Boolean)
      .join(" ");
    const head = [item.partner_name, fish || null].filter(Boolean).join(", ");
    if (head) parts.push(head);
    if (item.kg !== undefined) parts.push(formatKg(item.kg));
    if (item.actual_kg !== undefined && item.actual_kg !== null) {
      parts.push(`timbang aktual ${formatKg(item.actual_kg)}`);
    }
    if (item.price_per_kg !== undefined) parts.push(`${formatRupiah(item.price_per_kg)}/kg`);
    if (item.receivable !== undefined) parts.push(`piutang ${formatRupiah(item.receivable)}`);
    if (item.paid_amount !== undefined) {
      parts.push(`sudah dibayar ${formatRupiah(item.paid_amount)}`);
    }
    const outstanding =
      item.outstanding ??
      (item.receivable !== undefined && item.paid_amount !== undefined
        ? Math.max(0, item.receivable - item.paid_amount)
        : undefined);
    if (outstanding !== undefined) parts.push(`sisa ${formatRupiah(outstanding)}`);
    if ((item.overdue_days ?? 0) > 0) parts.push(`menunggak ${item.overdue_days} hari`);
    if (parts.length > 0) lines.push(`• ${parts.join(", ")}.`);
  }
  return lines.length > 0 ? lines.join("\n") : "Tidak ada piutang yang belum lunas.";
}

export type ReceivablesResponse = z.infer<typeof receivablesResponseSchema>;

/**
 * Teks piutang untuk model: message backend apa adanya bila ada, ringkasan
 * cadangan dari items bila tidak, plus message keandalan bila belum tercakup.
 */
export function formatReceivablesResponse(data: ReceivablesResponse): string {
  const message = data.message?.trim() ? data.message : null;
  const reliabilityMessage = data.reliability?.message?.trim() ? data.reliability.message : null;
  const main = message ?? summarizeReceivables(data.items ?? [], data.total_outstanding);
  if (reliabilityMessage && !main.includes(reliabilityMessage)) {
    return `${main}\n${reliabilityMessage}`;
  }
  return main;
}
