import { describe, expect, it } from "vitest";
import { detectImageType, isAllowedImageUrl } from "@/lib/storage";

const bytes = (...n: number[]) => new Uint8Array(n);
const text = (s: string) => new TextEncoder().encode(s);

describe("detectImageType", () => {
  it("detects jpeg, png and webp from magic bytes", () => {
    expect(detectImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(detectImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe("image/png");
    expect(detectImageType(text("RIFF\x10\x00\x00\x00WEBPVP8 "))).toBe("image/webp");
  });
  it("rejects svg, html, gif and tiny input", () => {
    expect(detectImageType(text("<svg"))).toBeNull();
    expect(detectImageType(text("<!DOCTYPE html"))).toBeNull();
    expect(detectImageType(text("GIF89a"))).toBeNull();
    expect(detectImageType(text("RIFF\x10\x00\x00\x00WAVEfmt "))).toBeNull();
    expect(detectImageType(bytes())).toBeNull();
  });
});

describe("isAllowedImageUrl", () => {
  it("allows local and blob urls", () => {
    expect(isAllowedImageUrl("/uploads/2026/12/a.jpg")).toBe(true);
    expect(isAllowedImageUrl("/assets/products/x.jpg")).toBe(true);
    expect(isAllowedImageUrl("https://abc.public.blob.vercel-storage.com/product/x.webp")).toBe(true);
  });
  it("rejects everything else", () => {
    expect(isAllowedImageUrl("https://evil.com/x.png")).toBe(false);
    expect(isAllowedImageUrl("/uploads/../.env")).toBe(false);
    expect(isAllowedImageUrl("javascript:alert(1)")).toBe(false);
    expect(isAllowedImageUrl("//evil.com/x.png")).toBe(false);
    expect(isAllowedImageUrl("http://abc.public.blob.vercel-storage.com/x.png")).toBe(false);
  });
});
