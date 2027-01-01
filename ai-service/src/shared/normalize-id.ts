/**
 * Normalisasi ejaan chat Indonesia lama/boomer untuk parsing, bukan untuk
 * ditampilkan balik ke manusia. Nama orang tidak dipakai dari hasil ini.
 *
 * Contoh: "setudju" -> "setuju", "tjukup" -> "cukup", "soewoen" -> "suwun",
 * "iyaaa" -> "iya", "yg" -> "yang", "matur nuwun" -> "terima kasih".
 */

const PHRASES: Array<[RegExp, string]> = [
  [/\bmatur\s+(?:nuwun|suwun)\b/g, "terima kasih"],
  [/\bmboten\s+purun\b/g, "tidak mau"],
  [/\bboten\s+purun\b/g, "tidak mau"],
  [/\bora\s+gelem\b/g, "tidak mau"],
];

const WORDS: Record<string, string> = {
  yg: "yang",
  dgn: "dengan",
  sdh: "sudah",
  blm: "belum",
  tdk: "tidak",
  ndak: "tidak",
  ndhak: "tidak",
  nggak: "tidak",
  enggak: "tidak",
  ngga: "tidak",
  gak: "tidak",
  ga: "tidak",
  boten: "tidak",
  mboten: "tidak",
  ora: "tidak",
  makasih: "terima kasih",
  mksh: "terima kasih",
  suwun: "terima kasih",
  nuwun: "terima kasih",
  nggeh: "iya",
  inggih: "iya",
  nggih: "iya",
  monggo: "silakan",
  purun: "mau",
  gelem: "mau",
  kulo: "saya",
  panjenengan: "anda",
  sampean: "anda",
  jenengan: "anda",
  regane: "harganya",
  rego: "harga",
  pinten: "berapa",
  sewu: "seribu",
};

/** Ejaan lama orde lama: dj->j, tj->c, oe->u, ch->kh. */
function oldSpelling(word: string): string {
  return word
    .replace(/dj/g, "j")
    .replace(/tj/g, "c")
    .replace(/oe/g, "u")
    .replace(/(?<!^)ch/g, "kh");
}

export function normalizeIndonesianChat(text: string): string {
  let normalized = text.toLowerCase().trim();
  // Huruf berulang gaya chat: iyaaa -> iya, okeee -> oke, siappp -> siap.
  normalized = normalized.replace(/([a-z])\1{2,}/g, "$1");
  for (const [pattern, replacement] of PHRASES) {
    normalized = normalized.replace(pattern, replacement);
  }
  normalized = normalized.replace(/[a-z]+/g, (word) => {
    const modern = oldSpelling(word);
    return WORDS[modern] ?? WORDS[word] ?? modern;
  });
  return normalized.replace(/\s+/g, " ").trim();
}

const UNITS: Record<string, number> = {
  nol: 0,
  satu: 1,
  dua: 2,
  tiga: 3,
  empat: 4,
  lima: 5,
  enam: 6,
  tujuh: 7,
  delapan: 8,
  sembilan: 9,
};

/**
 * Baca angka kata Indonesia: "dua puluh enam ribu" -> 26000,
 * "dua puluh enam ribu lima ratus" -> 26500, "seribu" -> 1000.
 * Mengembalikan null kalau bukan rangkaian angka kata yang utuh.
 */
export function parseIndonesianNumberWords(text: string): number | null {
  const words = normalizeIndonesianChat(text).split(" ").filter(Boolean);
  if (words.length === 0) return null;
  let total = 0;
  let current = 0;
  let seen = false;
  let previous = "";
  let lastScale = Number.POSITIVE_INFINITY;
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i] ?? "";
    if (word in UNITS) {
      if (previous === "unit" || previous === "teen") return null;
      current += UNITS[word] ?? 0;
      previous = "unit";
      seen = true;
    } else if (word === "sepuluh") {
      if (previous) return null;
      current += 10;
      previous = "teen";
      seen = true;
    } else if (word === "sebelas") {
      if (previous) return null;
      current += 11;
      previous = "teen";
      seen = true;
    } else if (word === "belas") {
      // "enam belas": satuan sebelumnya jadi belasan.
      if (current === 0 || current > 9) return null;
      current += 10;
      previous = "teen";
      seen = true;
    } else if (word === "puluh") {
      if (current === 0 || previous !== "unit") return null;
      current *= 10;
      previous = "tens";
      seen = true;
    } else if (word === "ratus" || word === "seratus") {
      if (previous === "hundreds" || (word === "seratus" && previous)) return null;
      current = (current === 0 ? 1 : current) * 100;
      previous = "hundreds";
      seen = true;
    } else if (word === "ribu" || word === "seribu") {
      if (lastScale <= 1000 || (word === "seribu" && previous)) return null;
      total += (current === 0 ? 1 : current) * 1000;
      current = 0;
      previous = "";
      lastScale = 1000;
      seen = true;
    } else if (word === "juta" || word === "sejuta") {
      if (lastScale <= 1_000_000 || (word === "sejuta" && previous)) return null;
      total += (current === 0 ? 1 : current) * 1_000_000;
      current = 0;
      previous = "";
      lastScale = 1_000_000;
      seen = true;
    } else if (word === "setengah") {
      current += 0.5;
      seen = true;
    } else {
      return null;
    }
  }
  return seen ? total + current : null;
}

/** Cari semua rangkaian angka kata yang mengandung ribu/juta di dalam teks. */
export function findNumberWordsPrices(text: string): number[] {
  const words = normalizeIndonesianChat(text).split(" ").filter(Boolean);
  const numberWords = new Set([
    ...Object.keys(UNITS),
    "sepuluh",
    "sebelas",
    "belas",
    "puluh",
    "ratus",
    "seratus",
    "ribu",
    "seribu",
    "juta",
    "sejuta",
    "setengah",
  ]);
  const values: number[] = [];
  for (let start = 0; start < words.length;) {
    const first = words[start] ?? "";
    if (!numberWords.has(first) || first === "ribu" || first === "juta") {
      start += 1;
      continue;
    }
    let end = start;
    while (end < words.length && numberWords.has(words[end] ?? "")) end += 1;
    const slice = words.slice(start, end);
    if (slice.some((w) => w === "ribu" || w === "seribu" || w === "juta" || w === "sejuta")) {
      const value = parseIndonesianNumberWords(slice.join(" "));
      if (value !== null && value > 0) values.push(value);
    }
    start = end;
  }
  return values;
}

/** Harga kata pertama, untuk pemanggil lama yang hanya butuh satu nilai. */
export function findNumberWordsPrice(text: string): number | null {
  return findNumberWordsPrices(text)[0] ?? null;
}
