/** Tanggal/ISO string → ISO string; null untuk nilai kosong. */
export const iso = (d: Date | string | null | undefined): string | null => {
  if (!d) return null;
  return d instanceof Date ? d.toISOString() : d;
};
