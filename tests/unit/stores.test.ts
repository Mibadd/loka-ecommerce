import { describe, expect, it } from "vitest";
import { generateStoreCode, slugify } from "@/lib/stores";

describe("slugify", () => {
  it("lower-cases and joins words with dashes", () => {
    expect(slugify("Toko Kopi Senja!")).toBe("toko-kopi-senja");
  });
  it("trims dashes and caps at 40 chars", () => {
    expect(slugify("  --Halo   Dunia-- ")).toBe("halo-dunia");
    expect(slugify("a".repeat(60))).toHaveLength(40);
  });
});

describe("generateStoreCode", () => {
  it("uses initials of the first three words", () => {
    expect(generateStoreCode("Toko Kopi Senja", new Set())).toBe("TKS");
  });
  it("pads a short name with its following letters", () => {
    expect(generateStoreCode("Batik", new Set())).toBe("BAT");
  });
  it("cycles the last char when taken", () => {
    expect(generateStoreCode("Toko Kopi Senja", new Set(["TKS"]))).toBe("TKA");
    expect(generateStoreCode("Toko Kopi Senja", new Set(["TKS", "TKA"]))).toBe("TKB");
  });
  it("moves on to digits and then the second char", () => {
    const taken = new Set(["TKS", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((c) => `TK${c}`)]);
    expect(generateStoreCode("Toko Kopi Senja", taken)).toBe("TK0");
    for (let d = 0; d <= 9; d++) taken.add(`TK${d}`);
    expect(generateStoreCode("Toko Kopi Senja", taken)).toBe("TAA");
  });
});
