/**
 * Rapikan transkrip STT untuk istilah domain yang sering lumer di model:
 * - "grade A es" → "Grade AS" / "grade B es" → "Grade BS"
 * - tanpa kata "grade": "AS aman" → "A es aman" (hanya bila diikuti kata kondisi es)
 * Tidak mengubah kata lain; kapitalisasi & tanda baca dibiarkan apa adanya.
 */
export function normalizeTranscript(text: string): string {
  return text
    .replace(/\bgrade\s+([ab])s\b/gi, (_match, grade: string) => `grade ${grade.toUpperCase()} es`)
    .replace(
      /\b([ab])s\s+(aman|menipis|habis)\b/gi,
      (_match, grade: string, ice: string) => `${grade.toUpperCase()} es ${ice.toLowerCase()}`,
    )
    .replace(/\s+/g, " ")
    .trim();
}
