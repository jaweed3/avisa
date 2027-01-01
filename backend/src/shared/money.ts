/** Satu aturan pembulatan uang: subtotal per baris deal, rupiah penuh. */
export function subtotalKg(kg: number, pricePerKg: number): number {
  return Math.round(kg * pricePerKg);
}

/** Total multi-line adalah jumlah subtotal tiap line, sama dengan total piutang deal. */
export function subtotalLines(lines: Array<{ kg: number; pricePerKg: number }>): number {
  return lines.reduce((sum, line) => sum + subtotalKg(line.kg, line.pricePerKg), 0);
}
