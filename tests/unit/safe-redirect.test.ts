import { describe, expect, it } from "vitest";
import { originFromHeaders, safeCallbackUrl } from "@/lib/safe-redirect";

const ADVERSARIAL = ["https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "/\r/evil.com", "%2F%09%2Fevil.com", "javascript:alert(1)", "evil", "", undefined, ["/a"]];

describe("safeCallbackUrl", () => {
  it("keeps same-origin relative paths", () => {
    expect(safeCallbackUrl("/checkout")).toBe("/checkout");
    expect(safeCallbackUrl("/orders?tab=paid")).toBe("/orders?tab=paid");
    expect(safeCallbackUrl("/orders?tab=unpaid")).toBe("/orders?tab=unpaid");
    expect(safeCallbackUrl("/p/loka-heavyweight-boxy-tee-offwhite")).toBe("/p/loka-heavyweight-boxy-tee-offwhite");
  });
  it("rejects absolute, protocol-relative and malformed values", () => {
    for (const v of ADVERSARIAL) {
      expect(safeCallbackUrl(v as string)).toBe("/");
    }
  });
  it("still rejects every adversarial value when an origin is given", () => {
    for (const v of ADVERSARIAL) {
      expect(safeCallbackUrl(v as string, "http://localhost:3000")).toBe("/");
    }
  });
  it("turns a same-origin absolute URL into its path", () => {
    const origin = "http://localhost:3000";
    expect(safeCallbackUrl("http://localhost:3000/orders", origin)).toBe("/orders");
    expect(safeCallbackUrl("http://localhost:3000/orders?tab=paid#x", origin)).toBe("/orders?tab=paid#x");
    expect(safeCallbackUrl("https://loka.example/checkout", "https://loka.example/")).toBe("/checkout");
  });
  it("rejects absolute URLs from another origin (host, port or scheme)", () => {
    const origin = "http://localhost:3000";
    for (const v of [
      "http://evil.com/orders",
      "http://localhost:3001/orders",
      "https://localhost:3000/orders",
      "http://localhost:3000.evil.com/orders",
      "http://user@evil.com/orders",
      "http://localhost:3000//evil.com",
      "http://localhost:3000/\t/evil.com",
    ]) {
      expect(safeCallbackUrl(v, origin)).toBe("/");
    }
    expect(safeCallbackUrl("http://localhost:3000/orders")).toBe("/");
    expect(safeCallbackUrl("http://localhost:3000/orders", "not a url")).toBe("/");
  });
});

describe("originFromHeaders", () => {
  const h = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });
  it("prefers forwarded host/proto and falls back to host over http", () => {
    expect(originFromHeaders(h({ host: "localhost:3000" }))).toBe("http://localhost:3000");
    expect(originFromHeaders(h({ host: "internal", "x-forwarded-host": "loka.example", "x-forwarded-proto": "https" }))).toBe(
      "https://loka.example",
    );
    expect(originFromHeaders(h({}))).toBeNull();
  });
});
