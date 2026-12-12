const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "10-Dec" or, with `year`, "10-Dec-2026" (device local time). "" for an unparseable date. */
export function formatVisitDate(iso: string, year = false): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const base = `${String(d.getDate()).padStart(2, "0")}-${MONTHS[d.getMonth()]}`;
  return year ? `${base}-${d.getFullYear()}` : base;
}
