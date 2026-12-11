import { describe, expect, it } from "vitest";
import { safeCallbackUrl } from "@/lib/safe-redirect";

describe("safeCallbackUrl", () => {
  it("keeps same-origin relative paths", () => {
    expect(safeCallbackUrl("/checkout")).toBe("/checkout");
    expect(safeCallbackUrl("/orders?tab=paid")).toBe("/orders?tab=paid");
    expect(safeCallbackUrl("/orders?tab=unpaid")).toBe("/orders?tab=unpaid");
    expect(safeCallbackUrl("/p/loka-heavyweight-boxy-tee-offwhite")).toBe("/p/loka-heavyweight-boxy-tee-offwhite");
  });
  it("rejects absolute, protocol-relative and malformed values", () => {
    for (const v of ["https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "/\r/evil.com", "%2F%09%2Fevil.com", "javascript:alert(1)", "evil", "", undefined, ["/a"]]) {
      expect(safeCallbackUrl(v as string)).toBe("/");
    }
  });
});
