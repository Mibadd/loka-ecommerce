import { describe, expect, it } from "vitest";
import { maskName, reviewInputSchema } from "@/lib/reviews";

describe("maskName", () => {
  it("masks multi-word names", () => expect(maskName("Budi Santoso")).toBe("B***i S."));
  it("masks three-letter names", () => expect(maskName("Ani")).toBe("A***i"));
  it("masks two-letter names", () => expect(maskName("Al")).toBe("A***"));
  it("handles a single letter and blanks", () => {
    expect(maskName("A")).toBe("A***");
    expect(maskName("  ")).toBe("Pembeli");
  });
});

describe("reviewInputSchema", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  it("trims the comment and turns empty into undefined", () => {
    expect(reviewInputSchema.parse({ orderItemId: id, rating: 5, comment: "  bagus  " }).comment).toBe("bagus");
    expect(reviewInputSchema.parse({ orderItemId: id, rating: 5, comment: "   " }).comment).toBeUndefined();
  });
  it("rejects bad rating and long comment", () => {
    expect(reviewInputSchema.safeParse({ orderItemId: id, rating: 0 }).success).toBe(false);
    expect(reviewInputSchema.safeParse({ orderItemId: id, rating: 6 }).success).toBe(false);
    expect(reviewInputSchema.safeParse({ orderItemId: id, rating: 2.5 }).success).toBe(false);
    expect(reviewInputSchema.safeParse({ orderItemId: id, rating: 3, comment: "x".repeat(1001) }).success).toBe(false);
  });
});
