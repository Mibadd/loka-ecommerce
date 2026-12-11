import { randomBytes } from "node:crypto";

const jakartaDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** 'YYYYMMDD' of `d` on the Asia/Jakarta calendar. */
export function jakartaDateStamp(d: Date): string {
  const parts = jakartaDate.formatToParts(d);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)!.value;
  return `${get("year")}${get("month")}${get("day")}`;
}

/** At least 4 digits; wider numbers are kept whole. */
const seqPart = (seq: number) => String(seq).padStart(4, "0");

/** 4 random uppercase hex chars. */
export function randomSuffix(): string {
  return randomBytes(2).toString("hex").toUpperCase();
}

/**
 * Midtrans order_id: 'PAY-20261211-0001-7F3A'. The sequence keeps it readable; the random
 * suffix keeps two environments (local, preview, prod) sharing one sandbox merchant from colliding.
 */
export function paymentOrderId(seq: number, d: Date, suffix: string = randomSuffix()): string {
  return `PAY-${jakartaDateStamp(d)}-${seqPart(seq)}-${suffix}`;
}

/** 'INV/20261211/LKE/0001'. */
export function invoiceNumber(storeCode: string, seq: number, d: Date): string {
  return `INV/${jakartaDateStamp(d)}/${storeCode}/${seqPart(seq)}`;
}
