import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { saveImage, MAX_IMAGE_BYTES } from "@/lib/storage";

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "loka-up-"));
  vi.stubEnv("UPLOAD_DIR", dir);
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", ""); // never hit real Blob
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("saveImage", () => {
  it("writes a valid png to the local driver", async () => {
    const { url } = await saveImage(PNG, "product");
    expect(url).toMatch(/^\/uploads\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.png$/);
    expect(existsSync(path.join(dir, url.replace(/^\/uploads\//, "")))).toBe(true);
  });

  it("rejects oversize images", async () => {
    const big = new Uint8Array(MAX_IMAGE_BYTES + 1);
    big.set([0xff, 0xd8, 0xff]);
    await expect(saveImage(big, "product")).rejects.toMatchObject({ code: "IMAGE_TOO_LARGE", status: 413 });
  });

  it("rejects unsupported types", async () => {
    await expect(saveImage(new TextEncoder().encode("<svg xmlns>"), "product")).rejects.toMatchObject({
      code: "IMAGE_TYPE",
      status: 415,
    });
  });

  it("fails closed in production without a blob token", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    await expect(saveImage(PNG, "store-logo")).rejects.toMatchObject({
      code: "STORAGE_NOT_CONFIGURED",
      status: 503,
    });
  });
});
