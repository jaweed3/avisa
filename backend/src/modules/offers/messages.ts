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

function replyHint(offerId: string): string {
  const code = offerId.replace(/-/g, "").slice(0, 6).toLowerCase();
  return (
    `Kalau cocok, balas YA #${code}. Kalau belum cocok, balas TOLAK #${code}, ` +
    `atau NEGO harga usulan #${code}, misalnya NEGO 27000 #${code}.`
  );
}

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
    ? `Ada jatah ${fish} yang belum diambil mitra sebelumnya, kami tawarkan ke Bapak/Ibu di ${formatRupiah(input.pricePerKg)}/kg.`
    : `Ada ${fish} yang kami tawarkan ke Bapak/Ibu di ${formatRupiah(input.pricePerKg)}/kg.`;
  return (
    `${opening}\n\n${replyHint(input.offerId)}\n\n` +
    `Mohon kabari sebelum ${formatDeadline(input.deadlineAt)} ya, supaya ikannya tidak menunggu terlalu lama.`
  );
}

export function reminderMessage(input: OfferMessageInput): string {
  const fish = input.species
    ? `${input.species}${input.grade ? ` grade ${input.grade}` : ""} ${formatKg(input.kg)}`
    : formatKg(input.kg);
  return (
    `Pak/Bu, mengingatkan penawaran ${fish} di ${formatRupiah(input.pricePerKg)}/kg tadi. ` +
    `Kami tunggu kabarnya sebelum ${formatDeadline(input.deadlineAt)} ya. ${replyHint(input.offerId)}`
  );
}

export function dealMessage(input: { kg: number; pricePerKg: number; receivable: number }): string {
  return (
    `Siap, terima kasih. ${formatKg(input.kg)} di ${formatRupiah(input.pricePerKg)}/kg ` +
    `sudah kami catat, totalnya ${formatRupiah(input.receivable)}. ` +
    "Nanti pelelang akan mengabari soal pengambilan dan pembayarannya."
  );
}

/** Kabar ke mitra: nego yang menunggu keputusan akhirnya disetujui pelelang. */
export function negoApprovedDealMessage(input: {
  kg: number;
  pricePerKg: number;
  receivable: number;
}): string {
  return (
    "Alhamdulillah Pak/Bu, pelelangnya setuju sama harga negonya. " +
    `Jadi ${formatKg(input.kg)} x *${formatRupiah(input.pricePerKg)}/kg*, ` +
    `subtotalnya *${formatRupiah(input.receivable)}*. Sudah saya catat ya, ` +
    "nanti pelelang akan mengabari soal pengambilan dan pembayarannya."
  );
}

/** Kabar ke mitra: usulan nego masih dalam kisaran yang bisa diterima langsung. */
export function negoAcceptedDealMessage(input: {
  kg: number;
  pricePerKg: number;
  receivable: number;
}): string {
  return (
    `Alhamdulillah Pak/Bu, usulan *${formatRupiah(input.pricePerKg)}/kg* bisa kami terima. ` +
    `Jadi ${formatKg(input.kg)} x *${formatRupiah(input.pricePerKg)}/kg*, ` +
    `subtotalnya *${formatRupiah(input.receivable)}*. Sudah saya catat ya, ` +
    "nanti pelelang akan mengabari soal pengambilan dan pembayarannya."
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
    `Untuk Bapak/Ibu pelelang: ${input.partnerName} mengusulkan ` +
    `*${formatRupiah(input.pricePerKg)}/kg* untuk ${formatKg(input.kg)}. ` +
    `Harga ini di bawah kisaran yang biasa saya setujui sendiri ` +
    `(paling rendah ${formatRupiah(input.floor)}/kg), jadi belum saya jawab setuju. ` +
    "Balas YA kalau Bapak/Ibu setujui, atau TIDAK kalau belum bisa ya."
  );
}

/**
 * Kabar ke mitra bahwa usulan negonya belum bisa diterima pelelang.
 * Harga batas pelelang tidak disebut, dan kalimat pengalihan mengikuti hasil
 * sebenarnya supaya tidak menjanjikan jatah sudah pindah kalau belum.
 */
export function negoDecisionRejectedMessage(input: {
  pricePerKg: number;
  redistributed: boolean;
}): string {
  const closing = input.redistributed
    ? "Jatahnya saya tawarkan ke mitra lain dulu ya, semoga penawaran berikutnya lebih cocok."
    : "Semoga penawaran berikutnya lebih cocok ya.";
  return (
    `Maaf Pak/Bu, usulan *${formatRupiah(input.pricePerKg)}/kg* tadi belum bisa kami terima. ` +
    `Terima kasih sudah mengabari. ${closing}`
  );
}

/** Konfirmasi deal terkunci ke pelelang: mitra, kilo, harga, dan piutangnya. */
export function dealLockedMessage(input: {
  partnerName: string;
  kg: number;
  pricePerKg: number;
  receivable: number;
  dealId: string;
}): string {
  return (
    `Kabar baik, ${input.partnerName} mengambil ${formatKg(input.kg)} di ` +
    `${formatRupiah(input.pricePerKg)}/kg, piutang ${formatRupiah(input.receivable)}. ` +
    "Stok sudah direservasi untuk mitra ini dan tidak ditawarkan ke mitra lain. " +
    "Menunggu pengambilan dan pembayaran."
  );
}

/** Kabar penyelesaian transaksi ke mitra, termasuk sisa yang belum dibayar. */
export function dealSettledMessage(input: {
  kg: number;
  actualKg: number;
  receivable: number;
  paidAmount: number;
  outstanding: number;
}): string {
  const rest =
    input.outstanding > 0
      ? `Masih ada sisa ${formatRupiah(input.outstanding)} yang belum dibayar.`
      : "Pembayaran lunas, terima kasih.";
  return (
    `Transaksi selesai: tercatat ${formatKg(input.actualKg)} dari ${formatKg(input.kg)} yang diambil. ` +
    `Total ${formatRupiah(input.receivable)}, dibayar ${formatRupiah(input.paidAmount)}. ${rest}`
  );
}

/** Kabar penyelesaian transaksi ke pelelang: nilai, yang sudah bayar, dan tunggakan. */
export function dealSettledPelelangMessage(input: {
  partnerName: string;
  kg: number;
  actualKg: number;
  receivable: number;
  paidAmount: number;
  outstanding: number;
}): string {
  const rest =
    input.outstanding > 0
      ? `Sisa piutang ${formatRupiah(input.outstanding)} (menunggak).`
      : "Piutang lunas.";
  return (
    `Transaksi ${input.partnerName} ditutup: ${formatKg(input.actualKg)} dari ${formatKg(input.kg)}, ` +
    `nilai ${formatRupiah(input.receivable)}, dibayar ${formatRupiah(input.paidAmount)}. ${rest}`
  );
}

/** Kabar pembatalan transaksi ke pelelang: stok dilepas dan piutang dinolkan. */
export function dealCancelledPelelangMessage(input: {
  partnerName: string;
  kg: number;
  pricePerKg: number;
  reason?: string;
}): string {
  return (
    `Transaksi ${input.partnerName} ${formatKg(input.kg)} di ${formatRupiah(input.pricePerKg)}/kg dibatalkan` +
    `${input.reason ? ` (${input.reason})` : ""}. Stok dilepas dan piutangnya dinolkan.`
  );
}

/** Kabar reservasi deal yang lewat batas waktu dan dilepas otomatis. */
export function dealHoldExpiredMessage(input: {
  partnerName: string;
  kg: number;
  receivable: number;
  timeoutMinutes: number;
}): string {
  return (
    `Reservasi stok ${input.partnerName} ${formatKg(input.kg)} (piutang ${formatRupiah(input.receivable)}) ` +
    `lewat batas waktu ${input.timeoutMinutes} menit tanpa pengambilan. ` +
    "Transaksi dibatalkan otomatis, stok dilepas ke alokasi berikutnya."
  );
}

/** Reservasi lewat batas waktu tapi sudah ada pembayaran: butuh keputusan pelelang. */
export function dealHoldNeedsDecisionMessage(input: {
  partnerName: string;
  kg: number;
  receivable: number;
  paidAmount: number;
  timeoutMinutes: number;
}): string {
  return (
    `Reservasi stok ${input.partnerName} ${formatKg(input.kg)} (piutang ${formatRupiah(input.receivable)}) ` +
    `lewat batas waktu ${input.timeoutMinutes} menit, tetapi sudah ada pembayaran ` +
    `${formatRupiah(input.paidAmount)}. Tidak dibatalkan otomatis, menunggu keputusan Bapak/Ibu pelelang.`
  );
}

/** Kabar ke pelelang: jatah tidak bisa dialihkan karena kandidat belum punya nomor WhatsApp. */
export function redistributeBlockedByWaMessage(input: {
  species: string;
  kg: number;
  partnerNames: string[];
}): string {
  return (
    `Penawaran ${input.species} ${formatKg(input.kg)} belum bisa dialihkan: ` +
    `mitra kandidat belum punya nomor WhatsApp terdaftar (${input.partnerNames.join(", ")}). ` +
    "Lengkapi nomor WhatsApp mitra, lalu alihkan manual dari halaman Penawaran."
  );
}

export const HELP_TEXT =
  "Bapak/Ibu bisa balas YA kalau cocok, TOLAK kalau belum, atau NEGO diikuti harga usulan, misalnya NEGO 27000.";
