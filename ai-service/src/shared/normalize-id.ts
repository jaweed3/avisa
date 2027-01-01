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
  [/\bterima\s+kasih\b/g, "terima kasih"],
];

const WORDS: Record<string, string> = {
  yg: "yang",
  dgn: "dengan",
  sdh: "sudah",
  blm: "belum",
  tdk: "tidak",
  tak: "tidak",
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
  return word.replace(/dj/g, "j").replace(/tj/g, "c").replace(/oe/g, "u").replace(/ch/g, "kh");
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
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i] ?? "";
    if (word in UNITS) {
      current += UNITS[word] ?? 0;
      seen = true;
    } else if (word === "sepuluh") {
      current += 10;
      seen = true;
    } else if (word === "sebelas") {
      current += 11;
      seen = true;
    } else if (word === "belas") {
      // "enam belas": satuan sebelumnya jadi belasan.
      if (current === 0 || current > 9) return null;
      current += 10;
      seen = true;
    } else if (word === "puluh") {
      if (current === 0) return null;
      current *= 10;
      seen = true;
    } else if (word === "ratus" || word === "seratus") {
      current = (current === 0 ? 1 : current) * 100;
      seen = true;
    } else if (word === "ribu" || word === "seribu") {
      total += (current === 0 ? 1 : current) * 1000;
      current = 0;
      seen = true;
    } else if (word === "juta" || word === "sejuta") {
      total += (current === 0 ? 1 : current) * 1_000_000;
      current = 0;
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

/** Cari rangkaian angka kata terpanjang yang mengandung ribu/juta di dalam teks. */
export function findNumberWordsPrice(text: string): number | null {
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
  let best: number | null = null;
  for (let start = 0; start < words.length; start += 1) {
    const first = words[start] ?? "";
    // "ribu" sendirian sesudah angka digit ("26 ribu") bukan harga kata kedua.
    if (!numberWords.has(first) || first === "ribu" || first === "juta") continue;
    for (let end = words.length; end > start; end -= 1) {
      const slice = words.slice(start, end);
      if (!slice.some((w) => w === "ribu" || w === "seribu" || w === "juta" || w === "sejuta")) {
        continue;
      }
      const value = parseIndonesianNumberWords(slice.join(" "));
      if (value !== null && value > 0) {
        if (best === null || value > best) best = value;
        break;
      }
    }
  }
  return best;
}
