import { describe, expect, it } from "vitest";
import { hasApparelSizes } from "@/lib/sizes";

describe("hasApparelSizes", () => {
  it("is true for clothing and shoe sizes", () => {
    expect(hasApparelSizes(["S", "M", "L", "XL"])).toBe(true);
    expect(hasApparelSizes(["28 (S)", "30 (M)"])).toBe(true);
    expect(hasApparelSizes(["39", "40", "41"])).toBe(true);
    expect(hasApparelSizes(["One Size", "M"])).toBe(true);
  });
  it("is false when every size is missing, One Size or a volume", () => {
    expect(hasApparelSizes(["One Size"])).toBe(false);
    expect(hasApparelSizes(["one size", null, ""])).toBe(false);
    expect(hasApparelSizes(["600 ml"])).toBe(false);
    expect(hasApparelSizes(["500ML", "1 ml"])).toBe(false);
    expect(hasApparelSizes([])).toBe(false);
  });
});
