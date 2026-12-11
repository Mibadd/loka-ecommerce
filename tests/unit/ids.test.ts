import { describe, expect, it } from "vitest";
import { invoiceNumber, jakartaDateStamp, paymentOrderId, randomSuffix } from "@/lib/ids";

describe("jakartaDateStamp", () => {
  it("uses the Asia/Jakarta calendar day (UTC+7)", () => {
    expect(jakartaDateStamp(new Date("2026-12-10T18:00:00Z"))).toBe("20261211");
    expect(jakartaDateStamp(new Date("2026-12-10T16:59:59Z"))).toBe("20261210");
    expect(jakartaDateStamp(new Date("2026-12-10T17:00:00Z"))).toBe("20261211");
  });

  it("zero-pads month and day and rolls the year", () => {
    expect(jakartaDateStamp(new Date("2026-01-05T00:00:00Z"))).toBe("20260105");
    expect(jakartaDateStamp(new Date("2026-12-31T17:30:00Z"))).toBe("20270101");
  });
});

describe("paymentOrderId", () => {
  const d = new Date("2026-12-11T03:00:00Z");
  it("formats PAY-YYYYMMDD-NNNN-XXXX with the given suffix", () => {
    expect(paymentOrderId(1, d, "A1B2")).toBe("PAY-20261211-0001-A1B2");
    expect(paymentOrderId(42, d, "FFFF")).toBe("PAY-20261211-0042-FFFF");
    expect(paymentOrderId(9999, d, "0000")).toBe("PAY-20261211-9999-0000");
  });
  it("widens past 9999 instead of truncating", () => {
    expect(paymentOrderId(12345, d, "ABCD")).toBe("PAY-20261211-12345-ABCD");
  });
  it("adds 4 random uppercase hex chars by default, so environments sharing a sequence do not collide", () => {
    const ids = Array.from({ length: 50 }, () => paymentOrderId(1, d));
    for (const id of ids) expect(id).toMatch(/^PAY-20261211-0001-[0-9A-F]{4}$/);
    expect(new Set(ids).size).toBeGreaterThan(1);
    expect(randomSuffix()).toMatch(/^[0-9A-F]{4}$/);
  });
});

describe("invoiceNumber", () => {
  it("formats INV/YYYYMMDD/<STORE>/NNNN in Jakarta time", () => {
    expect(invoiceNumber("LKE", 1, new Date("2026-12-11T03:00:00Z"))).toBe("INV/20261211/LKE/0001");
    expect(invoiceNumber("RCL", 27, new Date("2026-12-10T18:00:00Z"))).toBe("INV/20261211/RCL/0027");
    expect(invoiceNumber("KDU", 10000, new Date("2026-12-11T03:00:00Z"))).toBe("INV/20261211/KDU/10000");
  });
});
