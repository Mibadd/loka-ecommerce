import { afterEach, describe, expect, it, vi } from "vitest";
import { isDemoMode } from "@/lib/demo";

describe("isDemoMode", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is on outside production", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(isDemoMode()).toBe(true);
  });

  it("is off in production by default", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DEMO_MODE", "");
    expect(isDemoMode()).toBe(false);
  });

  it("is on in production when DEMO_MODE is true", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DEMO_MODE", "true");
    expect(isDemoMode()).toBe(true);
  });
});
