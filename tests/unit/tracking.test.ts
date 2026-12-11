import { describe, expect, it } from "vitest";
import { buildTrackingPlan, fnv1a, simulatedTrackingNumber, TOTAL_HOURS, visibleEvents } from "@/lib/tracking";

const ID = "3f2c1b7e-9a4d-4c8e-b1a2-5d6e7f809a1b";
const shippedAt = new Date("2026-12-01T00:00:00Z");
const base = { orderId: ID, courierCode: "jne" as const, originCity: "Jakarta Selatan", destCity: "Surabaya", shippedAt };
const HOUR = 3600_000;

describe("tracking", () => {
  it("REG JAVA total is 54h plus hash jitter, with four exact events", () => {
    const plan = buildTrackingPlan({ ...base, service: "REG", zone: "JAVA" });
    const total = 54 + (fnv1a(ID) % 7);
    expect(plan.plannedDeliveryAt.getTime() - shippedAt.getTime()).toBe(total * HOUR);
    expect(plan.events.map((e) => e.description)).toEqual([
      "Paket diserahkan ke JNE di Jakarta Selatan",
      "Paket dalam perjalanan ke Surabaya",
      "Paket dibawa kurir menuju alamat penerima",
      "Paket diterima",
    ]);
    expect(plan.events.map((e) => e.status)).toEqual(["IN_TRANSIT", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED"]);
    expect(plan.events.map((e) => Date.parse(e.at) - shippedAt.getTime())).toEqual([
      0,
      total * HOUR * 0.25,
      total * HOUR * 0.75,
      total * HOUR,
    ]);
  });

  it("INSTANT SAME_CITY is exactly 3h, NEXTDAY 20h, no jitter", () => {
    const p = buildTrackingPlan({ ...base, service: "INSTANT", zone: "SAME_CITY" });
    expect(p.plannedDeliveryAt.getTime() - shippedAt.getTime()).toBe(3 * HOUR);
    const n = buildTrackingPlan({ ...base, service: "NEXTDAY", zone: "OUTER" });
    expect(n.plannedDeliveryAt.getTime() - shippedAt.getTime()).toBe(20 * HOUR);
    expect(TOTAL_HOURS.REG).toEqual({ SAME_CITY: 30, REGIONAL: 30, JAVA: 54, OUTER: 80 });
  });

  it("is deterministic", () => {
    const a = buildTrackingPlan({ ...base, service: "REG", zone: "OUTER" });
    const b = buildTrackingPlan({ ...base, service: "REG", zone: "OUTER" });
    expect(a).toEqual(b);
  });

  it("visibleEvents shows only past events, newest first", () => {
    const plan = buildTrackingPlan({ ...base, service: "REG", zone: "JAVA" });
    expect(visibleEvents(plan.events, new Date(shippedAt.getTime() + HOUR))).toHaveLength(1);
    const all = visibleEvents(plan.events, plan.plannedDeliveryAt);
    expect(all).toHaveLength(4);
    expect(all[0].status).toBe("DELIVERED");
    expect(visibleEvents(plan.events, new Date(shippedAt.getTime() - 1))).toHaveLength(0);
  });

  it("simulated tracking numbers have courier prefix and 12 digits", () => {
    expect(simulatedTrackingNumber("jnt", ID)).toMatch(/^JNT\d{12}$/);
    expect(simulatedTrackingNumber("jne", ID)).toMatch(/^JNE\d{12}$/);
    expect(simulatedTrackingNumber("sicepat", ID)).toMatch(/^SCP\d{12}$/);
    expect(simulatedTrackingNumber("jne", ID)).toBe(simulatedTrackingNumber("jne", ID));
  });
});
