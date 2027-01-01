import { formatKg, formatRupiah } from "../offers/messages";

/** Satu baris rencana alokasi yang disebut di pesan pelelang. */
export interface AllocationReadyLine {
  partnerName: string;
  species?: string | null;
  grade?: string | null;
  kg: number;
  pricePerKg: number;
}

const MAX_LINES_IN_MESSAGE = 5;

/**
 * Kabar ke pelelang bahwa draft alokasi siap dan menunggu keputusan approval.
 * Hanya hal yang butuh keputusan yang dikirim ke pelelang (AGENT.md Communicate).
 */
export function allocationReadyMessage(input: {
  allocationId: string;
  totalKg: number;
  lines: AllocationReadyLine[];
}): string {
  const head =
    `Rencana alokasi ${input.allocationId} siap di-approve: ` +
    `${input.lines.length} baris, total ${formatKg(input.totalKg)}.`;
  if (input.lines.length === 0) {
    return (
      `${head} Belum ada mitra yang cocok dengan kebutuhan dan kapasitas hari ini, ` +
      "jadi rencananya kosong. Penawaran belum dikirim; menunggu keputusan Bapak/Ibu pelelang."
    );
  }
  const shown = input.lines.slice(0, MAX_LINES_IN_MESSAGE).map((line) => {
    const fish = line.species ? `${line.species}${line.grade ? ` grade ${line.grade}` : ""} ` : "";
    return `- ${line.partnerName}: ${fish}${formatKg(line.kg)} di ${formatRupiah(line.pricePerKg)}/kg`;
  });
  const hidden = input.lines.length - MAX_LINES_IN_MESSAGE;
  const rest = hidden > 0 ? [`- dan ${hidden} baris lain`] : [];
  return (
    `${head}\n${[...shown, ...rest].join("\n")}\n\n` +
    "Penawaran belum dikirim ke mitra; menunggu keputusan Bapak/Ibu pelelang."
  );
}

/** Kabar ke pelelang: aturan cadangan tidak bisa auto-approve karena nomor WA mitra belum siap. */
export function autoApproveBlockedByWaMessage(input: {
  allocationId: string;
  reason: string;
}): string {
  return `Aturan cadangan tidak bisa menyetujui alokasi ${input.allocationId} otomatis: ${input.reason}`;
}

/** Kabar ke pelelang bahwa batch turun grade otomatis karena kesegarannya habis. */
export function autoDowngradeMessage(input: {
  species: string;
  kg: number;
  remainingMinutes: number;
}): string {
  return (
    `Batch ${input.species} ${formatKg(input.kg)} grade A kesegarannya habis ` +
    `(sisa ${input.remainingMinutes} menit). Grade diturunkan ke B dan penawaran aktifnya ` +
    "dialihkan ke pengolah."
  );
}
