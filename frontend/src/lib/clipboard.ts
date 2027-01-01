/** Salin teks ke clipboard; `false` bila browser menolak (izin / konteks tidak aman). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
