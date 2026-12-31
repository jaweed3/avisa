/**
 * Context biasing TinyASR untuk domain Avisa: daftar istilah TPI (grade, es,
 * nama ikan, mitra) supaya kata domain tidak hilang/lumer jadi kata lain.
 * Skor 1,5–2,5 aman; >=3,5 mulai berhalusinasi (hasil spike).
 */
export const AVISA_STT_BIAS_SCORE = 2;

export const AVISA_STT_CONTEXT_TITLE = "Avisa TPI";

export const AVISA_STT_CONTEXT_CAPTION =
  "Percakapan pelelang dan mitra tentang hasil tangkapan ikan di TPI";

export const AVISA_STT_GLOSSARY =
  "Istilah: grade A, grade B, es aman, es menipis, es habis, tongkol, tuna, kakap, cumi, " +
  "kembung, layang, cakalang, tenggiri, kerapu, bandeng, ikan, kilo, kg, nego, harga, setuju, " +
  "tolak, ambil, resto bahari, resto layar, pasar segar, pasar subuh, pengolah pindang, " +
  "pengolah abon, umkm sambal, piutang, pelunasan, laporan harian, stok, alokasi, penawaran, deal, tunai";

export interface SttContext {
  title: string;
  description: string;
  caption: string;
}

/** Susun konteks biasing; `descriptionOverride` (env TINYASR_CONTEXT) menimpa glossary default. */
export function avisaSttContext(descriptionOverride?: string): SttContext {
  return {
    title: AVISA_STT_CONTEXT_TITLE,
    description: descriptionOverride?.trim() || AVISA_STT_GLOSSARY,
    caption: AVISA_STT_CONTEXT_CAPTION,
  };
}
