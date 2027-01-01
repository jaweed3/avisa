/**
 * Formatter deterministik teks keluar WhatsApp.
 *
 * Model dan template kadang mengeluarkan markdown (**tebal**, # judul,
 * tabel, pagar kode) yang di WhatsApp tampil apa adanya dan terlihat aneh.
 * Fungsi ini mengubahnya jadi format WhatsApp yang benar sebelum pesan
 * masuk outbox: tebal satu asterisk seperlunya, judul dan tabel jadi teks
 * biasa, bullet jadi baris rapi, UUID penuh dibuang. URL tidak disentuh
 * supaya link undangan tetap utuh.
 */

const URL_PATTERN = /https?:\/\/[^\s)]+/g;
const UUID_PATTERN = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

function isTableSeparator(line: string): boolean {
  return /^\s*\|?[\s:|-]+\|?\s*$/.test(line) && line.includes("-");
}

function tableRowToText(line: string): string {
  const cells = line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim())
    .filter((cell) => cell.length > 0);
  if (cells.length === 0) return "";
  if (cells.length === 2) return `${cells[0]}: ${cells[1]}`;
  return cells.join(" • ");
}

export function formatWhatsAppText(raw: string): string {
  // Lindungi URL dari semua transformasi di bawah.
  const urls: string[] = [];
  let text = raw.replace(URL_PATTERN, (url) => {
    urls.push(url);
    return `__AVISA_URL_${urls.length - 1}__`;
  });

  text = text
    // Pagar kode: buang pagarnya, isinya tetap.
    .replace(/```[a-zA-Z0-9_-]*\n?/g, "")
    .replace(/```/g, "")
    // Link markdown [teks](url) sudah terlanjur url-nya dilindungi di atas,
    // bentuk sisanya [teks](placeholder) diratakan jadi teks saja.
    .replace(/\[([^\]]+)\]\((__AVISA_URL_\d+__)\)/g, "$1: $2")
    // Tebal markdown jadi tebal WhatsApp (satu asterisk).
    .replace(/\*\*\*([^*]+)\*\*\*/g, "*$1*")
    .replace(/\*\*([^*]+)\*\*/g, "*$1*")
    .replace(/__([^_]+)__/g, "*$1*")
    // Kode inline jadi teks biasa.
    .replace(/`([^`]+)`/g, "$1")
    // Coret markdown ~~teks~~ jadi coret WhatsApp ~teks~.
    .replace(/~~([^~]+)~~/g, "~$1~")
    // Sisa penanda tebal yang tidak berpasangan dibuang, bukan ditampilkan.
    .replace(/\*\*/g, "");

  const lines = text.split("\n").map((line) => {
    const trimmed = line.trimEnd();
    if (isTableSeparator(trimmed)) return null;
    if (/^\s*\|.*\|\s*$/.test(trimmed)) return tableRowToText(trimmed);
    return trimmed
      .replace(/^\s{0,3}#{1,6}\s+/, "") // judul markdown jadi teks biasa
      .replace(/^\s*>\s?/, "") // blockquote
      .replace(/^(\s*)[-*+]\s+/, "$1• ") // bullet markdown jadi bullet rapi
      .replace(/^\s*(-{3,}|\*{3,}|_{3,})\s*$/, ""); // garis pemisah dibuang
  });

  text = lines
    .filter((line): line is string => line !== null)
    .join("\n")
    // UUID internal tidak pernah dibaca manusia.
    .replace(new RegExp(`\\s*${UUID_PATTERN.source}`, "gi"), "")
    .replace(/\s+([.,;:!?])/g, "$1")
    // Maksimal satu baris kosong antar paragraf.
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return text.replace(/__AVISA_URL_(\d+)__/g, (_, index: string) => urls[Number(index)] ?? "");
}
