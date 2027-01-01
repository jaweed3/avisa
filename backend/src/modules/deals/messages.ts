import { formatKg, formatRupiah } from "../offers/messages";

/** Kalimat koreksi timbang ke mitra: angka baru dan sisa yang masih ditagih. */
export function weighCorrectedPartnerMessage(input: {
  species: string;
  grade: string;
  oldKg: number;
  actualKg: number;
  pricePerKg: number;
  receivable: number;
  paidAmount: number;
  outstanding: number;
}): string {
  const rest =
    input.outstanding > 0
      ? `Sudah dibayar ${formatRupiah(input.paidAmount)}, sisa utangnya *${formatRupiah(input.outstanding)}*.`
      : "Pembayarannya sudah lunas, terima kasih.";
  return (
    `Siap Pak/Bu, timbangan ${input.species} grade ${input.grade} saya koreksi dari ` +
    `${formatKg(input.oldKg)} menjadi *${formatKg(input.actualKg)}* di ` +
    `${formatRupiah(input.pricePerKg)}/kg. Subtotal barunya *${formatRupiah(input.receivable)}*. ${rest}`
  );
}

export function weighCorrectedPelelangMessage(input: {
  partnerName: string;
  species: string;
  grade: string;
  oldKg: number;
  actualKg: number;
  receivable: number;
  outstanding: number;
}): string {
  return (
    `Siap Pak/Bu, timbangan ${input.partnerName} untuk ${input.species} grade ${input.grade} ` +
    `saya koreksi dari ${formatKg(input.oldKg)} menjadi ${formatKg(input.actualKg)}. ` +
    `Subtotalnya ${formatRupiah(input.receivable)}, sisa piutangnya ${formatRupiah(input.outstanding)}. ` +
    "Mitranya sudah saya kabari juga."
  );
}

export function dealCancelApprovedPartnerMessage(input: {
  species: string;
  grade: string;
  kg: number;
  refundDue: number;
}): string {
  const refund =
    input.refundDue > 0
      ? ` Pembayaran ${formatRupiah(input.refundDue)} yang sudah masuk saya catat untuk dikembalikan pelelang.`
      : "";
  return (
    `Baik Pak/Bu, transaksi ${input.species} grade ${input.grade} ${formatKg(input.kg)} ` +
    `sudah dibatalkan dan piutangnya dinolkan.${refund} Terima kasih sudah mengabari.`
  );
}

export function dealCancelRejectedPartnerMessage(input: {
  species: string;
  grade: string;
  kg: number;
}): string {
  return (
    `Maaf Pak/Bu, pembatalan ${input.species} grade ${input.grade} ${formatKg(input.kg)} ` +
    "belum bisa disetujui pelelang, jadi transaksinya tetap berlaku ya. " +
    "Kalau ada kendala pengambilan, kabari saya lagi supaya saya teruskan."
  );
}

export function paymentRecordedPartnerMessage(input: {
  amount: number;
  totalOutstanding: number;
}): string {
  return input.totalOutstanding > 0
    ? `Terima kasih Pak/Bu, pembayaran *${formatRupiah(input.amount)}* sudah saya catat. ` +
        `Sisa utang Bapak/Ibu sekarang *${formatRupiah(input.totalOutstanding)}*.`
    : `Terima kasih Pak/Bu, pembayaran *${formatRupiah(input.amount)}* sudah saya catat. ` +
        "Utang Bapak/Ibu sudah lunas.";
}

export function paymentReminderPartnerMessage(input: {
  totalOutstanding: number;
  oldestSpecies: string;
  overdueDays: number;
}): string {
  return (
    `Pak/Bu, mengingatkan sisa utang ${input.oldestSpecies} dan transaksi lain totalnya ` +
    `*${formatRupiah(input.totalOutstanding)}*, sudah lewat tempo ${input.overdueDays} hari. ` +
    "Kalau sudah dibayar, boleh kabari saya supaya catatannya saya sesuaikan. Terima kasih ya."
  );
}
