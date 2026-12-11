import { describe, expect, it } from "vitest";
import { authConfig } from "@/lib/auth.config";

type AuthorizedArgs = Parameters<typeof authConfig.callbacks.authorized>[0];
const run = (path: string, user?: object) =>
  authConfig.callbacks.authorized({
    auth: user ? { user } : null,
    request: { nextUrl: new URL(`http://localhost:3000${path}`) },
  } as unknown as AuthorizedArgs);

describe("authorized callback", () => {
  it("redirects logged-out visitors from /seller to login with a relative callbackUrl", async () => {
    const res = (await run("/seller/products?x=1")) as Response;
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname + new URL(res.headers.get("location")!).search).toBe(
      "/login?callbackUrl=%2Fseller%2Fproducts%3Fx%3D1",
    );
  });

  it("redirects the bare /seller path too", async () => {
    expect(((await run("/seller")) as Response).status).toBe(307);
  });

  it("lets logged-in users through and leaves public paths alone", async () => {
    expect(await run("/seller", { id: "u1" })).toBe(true);
    expect(await run("/products")).toBe(true);
  });
});
