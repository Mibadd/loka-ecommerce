import type { CourierCode, ServiceLevel, Zone } from "@/lib/shipping-simulator";
import { COURIER_NAMES } from "@/lib/couriers";

export type TrackingEvent = {
  at: string;
  status: "IN_TRANSIT" | "OUT_FOR_DELIVERY" | "DELIVERED";
  description: string;
};

const HOUR = 3600_000;

export const TOTAL_HOURS: Record<ServiceLevel, Record<Zone, number>> = {
  INSTANT: { SAME_CITY: 3, REGIONAL: 3, JAVA: 3, OUTER: 3 },
  NEXTDAY: { SAME_CITY: 20, REGIONAL: 20, JAVA: 20, OUTER: 20 },
  REG: { SAME_CITY: 30, REGIONAL: 30, JAVA: 54, OUTER: 80 },
};

/** 32-bit FNV-1a: small, deterministic, good enough to spread jitter and tracking digits. */
export function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function buildTrackingPlan(i: {
  orderId: string;
  courierCode: CourierCode;
  service: ServiceLevel;
  zone: Zone;
  originCity: string;
  destCity: string;
  shippedAt: Date;
}): { events: TrackingEvent[]; plannedDeliveryAt: Date } {
  const jitter = i.service === "REG" ? fnv1a(i.orderId) % 7 : 0;
  const totalMs = (TOTAL_HOURS[i.service][i.zone] + jitter) * HOUR;
  const courier = COURIER_NAMES[i.courierCode] ?? i.courierCode.toUpperCase();
  const at = (fraction: number) => new Date(i.shippedAt.getTime() + Math.round(totalMs * fraction));
  const events: TrackingEvent[] = [
    { at: at(0).toISOString(), status: "IN_TRANSIT", description: `Paket diserahkan ke ${courier} di ${i.originCity}` },
    { at: at(0.25).toISOString(), status: "IN_TRANSIT", description: `Paket dalam perjalanan ke ${i.destCity}` },
    { at: at(0.75).toISOString(), status: "OUT_FOR_DELIVERY", description: "Paket dibawa kurir menuju alamat penerima" },
    { at: at(1).toISOString(), status: "DELIVERED", description: "Paket diterima" },
  ];
  return { events, plannedDeliveryAt: at(1) };
}

/** Events already happened at `now`, newest first. */
export function visibleEvents(events: TrackingEvent[], now: Date): TrackingEvent[] {
  return events
    .filter((e) => Date.parse(e.at) <= now.getTime())
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

const PREFIX: Record<CourierCode, string> = { jne: "JNE", jnt: "JNT", sicepat: "SCP" };

export function simulatedTrackingNumber(courierCode: CourierCode, orderId: string): string {
  let h = 0;
  for (let i = 0; i < orderId.length; i++) h = (h * 31 + orderId.charCodeAt(i)) % 1_000_000_000_000;
  return `${PREFIX[courierCode]}${String(h).padStart(12, "0")}`;
}
