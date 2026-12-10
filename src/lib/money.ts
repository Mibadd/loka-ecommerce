/** Format integer Rupiah as "Rp189.000" (manual thousand dots, no Intl dependency). */
export function formatRupiah(n: number): string {
  const rounded = Math.round(n);
  const digits = Math.abs(rounded).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${rounded < 0 ? "-" : ""}Rp${digits}`;
}
