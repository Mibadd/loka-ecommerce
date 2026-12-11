const WIB = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** "10 Des 2026, 07.00 WIB" for a Date or ISO string. */
export function formatWib(d: Date | string): string {
  return `${WIB.format(typeof d === "string" ? new Date(d) : d)} WIB`;
}

const WIB_DATE = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric" });

/** "10 Des 2026" for a Date or ISO string. */
export function formatWibDate(d: Date | string): string {
  return WIB_DATE.format(typeof d === "string" ? new Date(d) : d);
}
