import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({ requireUser: vi.fn() }));
import { resetDb } from "../setup/db";
import { requireUser } from "@/lib/session";
import { registerUser } from "@/lib/users";
import { POST, PATCH } from "@/app/api/seller/store/route";

const req = (method: string, body: unknown) =>
  new Request("http://localhost/api/seller/store", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

describe("/api/seller/store", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("POST opens a store and PATCH saves settings, both with JSON-safe bodies", async () => {
    const u = await registerUser({ email: "route@example.com", password: "Passw0rd!x", fullName: "Route User" });
    vi.mocked(requireUser).mockResolvedValue({ id: u.id, role: "BUYER", email: "route@example.com", name: "Route User" });

    const created = await POST(
      req("POST", { name: "Toko Rute", slug: "toko-rute", province: "DKI Jakarta", city: "Jakarta Selatan" }),
    );
    expect(created.status).toBe(201);
    const c = await created.json();
    expect(c).toMatchObject({ slug: "toko-rute", name: "Toko Rute", code: "TRO" });
    expect(c).not.toHaveProperty("walletBalance");

    const patched = await PATCH(
      req("PATCH", {
        name: "Toko Rute Baru",
        description: null,
        province: "DKI Jakarta",
        city: "Jakarta Selatan",
        operatingHours: null,
        logoUrl: null,
        bannerUrl: null,
        bankName: null,
        bankAccountNumber: null,
        bankAccountName: null,
      }),
    );
    expect(patched.status).toBe(200);
    expect(await patched.json()).toMatchObject({ name: "Toko Rute Baru", slug: "toko-rute" });
  });
});
