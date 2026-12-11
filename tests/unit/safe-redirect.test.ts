import { describe, expect, it } from "vitest";
import { safeCallbackUrl } from "@/lib/safe-redirect";

describe("safeCallbackUrl", () => {
  it("keeps same-origin relative paths", () => {
    expect(safeCallbackUrl("/checkout")).toBe("/checkout");
    expect(safeCallbackUrl("/orders?tab=paid")).toBe("/orders?tab=paid");
  });
  it("rejects absolute, protocol-relative and malformed values", () => {
    for (const v of ["https://evil.com", "//evil.com", "/\\evil.com", "javascript:alert(1)", "evil", "", undefined, ["/a"]]) {
      expect(safeCallbackUrl(v as string)).toBe("/");
    }
  });
});
