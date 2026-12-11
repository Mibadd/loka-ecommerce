import { describe, expect, it } from "vitest";
import { jakartaMonthRange } from "@/lib/seller-dashboard";

describe("jakartaMonthRange", () => {
  it("rolls into the next month at 17:00Z (00:00 WIB)", () => {
    const r = jakartaMonthRange(new Date("2026-11-30T17:30:00Z"));
    expect(r.start.toISOString()).toBe("2026-11-30T17:00:00.000Z");
    expect(r.end.toISOString()).toBe("2026-12-31T17:00:00.000Z");
  });

  it("stays in the previous WIB month one minute before the boundary", () => {
    const r = jakartaMonthRange(new Date("2026-11-30T16:59:00Z"));
    expect(r.start.toISOString()).toBe("2026-10-31T17:00:00.000Z");
    expect(r.end.toISOString()).toBe("2026-11-30T17:00:00.000Z");
  });

  it("handles the year boundary", () => {
    const r = jakartaMonthRange(new Date("2026-12-20T00:00:00Z"));
    expect(r.start.toISOString()).toBe("2026-11-30T17:00:00.000Z");
    expect(r.end.toISOString()).toBe("2026-12-31T17:00:00.000Z");
    const s = jakartaMonthRange(new Date("2026-12-31T17:00:00Z"));
    expect(s.start.toISOString()).toBe("2026-12-31T17:00:00.000Z");
    expect(s.end.toISOString()).toBe("2027-01-31T17:00:00.000Z");
  });
});
