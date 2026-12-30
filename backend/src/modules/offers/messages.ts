import { offerCode } from "./code";

/**
 * Semua kalimat WhatsApp untuk mitra dirangkai di sini.
 * Nadanya seperti petugas TPI yang sopan dan jelas, bukan log sistem:
 * sapa, sebut ikannya, harga dan batas waktunya, lalu cara membalas.
 * Angka dan keputusan tetap dari domain; file ini hanya memilih kata.
 */

export function formatRupiah(value: number): string {
  return `Rp${new Intl.NumberFormat("id-ID").format(value)}`;
}

export function formatKg(value: number): string {
  return `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(value)} kg`;
}

function jakartaDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** "hari ini pukul 06.45 WIB" atau "30 Desember pukul 06.45 WIB". */
export function formatDeadline(deadline: Date, now = new Date()): string {
  const time = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(deadline)
    .replace(":", ".");
  if (jakartaDateKey(deadline) === jakartaDateKey(now)) return `hari ini pukul ${time} WIB`;
  const day = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "long",
  }).format(deadline);
  return `${day} pukul ${time} WIB`;
}

const replyHint =
  "Kalau cocok, balas YA. Kalau belum cocok, balas TOLAK, atau NEGO diikuti harga usulan, misalnya NEGO 27000.";

export interface OfferMessageInput {
  offerId: string;
  species?: string;
  grade?: string;
  kg: number;
  pricePerKg: number;
  deadlineAt: Date;
  redistributed?: boolean;
}

export function offerMessage(input: OfferMessageInput): string {
  const fish = input.species
    ? `${input.species}${input.grade ? ` grade ${input.grade}` : ""} ${formatKg(input.kg)}`
    : formatKg(input.kg);
  const opening = input.redistributed
    ? `Halo, ini Avisa. Ada jatah ${fish} yang belum diambil mitra sebelumnya, kami tawarkan ke Bapak/Ibu di ${formatRupiah(input.pricePerKg)}/kg.`
    : `Halo, ini Avisa. Ada ${fish} yang kami tawarkan ke Bapak/Ibu di ${formatRupiah(input.pricePerKg)}/kg.`;
  return (
    `${opening}\n\n${replyHint}\n\n` +
    `Mohon kabari sebelum ${formatDeadline(input.deadlineAt)} ya, supaya ikannya tidak menunggu terlalu lama. ` +
    `Kode penawarannya #${offerCode(input.offerId)}.`
  );
}

export function reminderMessage(input: OfferMessageInput): string {
  const fish = input.species
    ? `${input.species}${input.grade ? ` grade ${input.grade}` : ""} ${formatKg(input.kg)}`
    : formatKg(input.kg);
  return (
    `Halo, mengingatkan penawaran ${fish} di ${formatRupiah(input.pricePerKg)}/kg tadi. ` +
    `Kami tunggu kabarnya sebelum ${formatDeadline(input.deadlineAt)} ya. ${replyHint} ` +
    `Kode penawarannya #${offerCode(input.offerId)}.`
  );
}

export function dealMessage(input: { kg: number; pricePerKg: number; receivable: number }): string {
  return (
    `Siap, terima kasih. ${formatKg(input.kg)} di ${formatRupiah(input.pricePerKg)}/kg ` +
    `sudah kami catat, totalnya ${formatRupiah(input.receivable)}. ` +
    "Nanti pelelang akan mengabari soal pengambilan dan pembayarannya."
  );
}

export function escalationMessage(input: {
  partnerName: string;
  offerId: string;
  kg: number;
  pricePerKg: number;
  floor: number;
}): string {
  return (
    `Ada usulan harga yang perlu keputusan Bapak/Ibu pelelang. ${input.partnerName} ` +
    `mengusulkan ${formatRupiah(input.pricePerKg)}/kg untuk ${formatKg(input.kg)} ` +
    `(kode #${offerCode(input.offerId)}), di bawah batas izin ${formatRupiah(input.floor)}/kg. ` +
    "Belum kami setujui, menunggu keputusan Bapak/Ibu."
  );
}

export const HELP_TEXT =
  "Bapak/Ibu bisa balas YA kalau cocok, TOLAK kalau belum, atau NEGO diikuti harga usulan, misalnya NEGO 27000.";
