import { describe, expect, it } from "vitest";
import { formatRupiah } from "@/lib/money";

describe("formatRupiah", () => {
  it("formats thousands with dots", () => {
    expect(formatRupiah(189000)).toBe("Rp189.000");
    expect(formatRupiah(1250000)).toBe("Rp1.250.000");
  });
  it("formats zero", () => {
    expect(formatRupiah(0)).toBe("Rp0");
  });
  it("formats negatives with leading minus", () => {
    expect(formatRupiah(-50000)).toBe("-Rp50.000");
  });
});
