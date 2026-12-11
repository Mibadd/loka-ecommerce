import { describe, expect, it } from "vitest";
import { sellerNet } from "@/lib/wallet";

describe("sellerNet", () => {
  it("subtracts the platform fee", () => {
    expect(sellerNet({ subtotalAmount: 189000, storeDiscount: 0, platformFee: 5670 })).toEqual({
      gross: 189000,
      fee: 5670,
      net: 183330,
    });
  });
  it("subtracts the store discount first", () => {
    expect(sellerNet({ subtotalAmount: 189000, storeDiscount: 20000, platformFee: 5670 })).toEqual({
      gross: 169000,
      fee: 5670,
      net: 163330,
    });
  });
  it("clamps fee to gross", () => {
    expect(sellerNet({ subtotalAmount: 100000, storeDiscount: 100000, platformFee: 3000 })).toEqual({
      gross: 0,
      fee: 0,
      net: 0,
    });
  });
});
