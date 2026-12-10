import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../setup/db";
import { prisma } from "@/lib/prisma";
import { authorizeCredentials, handleGoogleSignIn } from "@/lib/auth-callbacks";
import { jwtCallback, sessionCallback } from "@/lib/auth-callbacks-pure";
import { registerUser } from "@/lib/users";
import { addToCart, getCart } from "@/lib/cart";

describe("authorizeCredentials", () => {
  beforeEach(resetDb);

  it("returns null for unknown email, wrong password, bad input", async () => {
    expect(await authorizeCredentials({ email: "nobody@loka.id", password: "loka12345" })).toBeNull();
    expect(await authorizeCredentials({ email: "buyer@loka.id", password: "salah-banget" })).toBeNull();
    expect(await authorizeCredentials({ email: "bukan-email", password: "x" })).toBeNull();
    expect(await authorizeCredentials(undefined)).toBeNull();
  });

  it("returns null for a Google-only user (null hash)", async () => {
    await prisma.user.create({ data: { email: "g@example.com", fullName: "Gee", passwordHash: null } });
    expect(await authorizeCredentials({ email: "g@example.com", password: "anything1" })).toBeNull();
  });

  it("returns the user without passwordHash for valid credentials", async () => {
    const res = await authorizeCredentials({ email: "Buyer@loka.id", password: "loka12345" });
    const u = await prisma.user.findUniqueOrThrow({ where: { email: "buyer@loka.id" } });
    expect(res).toEqual({ id: u.id, email: "buyer@loka.id", name: u.fullName, role: "BUYER" });
    expect(res).not.toHaveProperty("passwordHash");
  });
});

describe("handleGoogleSignIn", () => {
  beforeEach(resetDb);

  it("denies unverified or missing email", async () => {
    expect(await handleGoogleSignIn({ email: "new@example.com", email_verified: false })).toBe(false);
    expect(await handleGoogleSignIn({ email: "new@example.com" })).toBe(false);
    expect(await handleGoogleSignIn(undefined)).toBe(false);
    expect(await prisma.user.count({ where: { email: "new@example.com" } })).toBe(0);
  });

  it("refuses to link an existing password account and leaves it untouched", async () => {
    const before = await prisma.user.findUniqueOrThrow({ where: { email: "buyer@loka.id" } });
    const res = await handleGoogleSignIn({ email: "buyer@loka.id", email_verified: true, name: "X" });
    expect(res).toBe("/login?error=EmailTerdaftar");
    const after = await prisma.user.findUniqueOrThrow({ where: { email: "buyer@loka.id" } });
    expect(after.passwordHash).toBe(before.passwordHash);
    expect(after.role).toBe(before.role);
    expect(after.fullName).toBe(before.fullName);
  });

  it("creates a BUYER with null hash for a new email, and reuses it next time", async () => {
    const res = await handleGoogleSignIn({ email: "New@Example.com", email_verified: true, name: "Nia", picture: "http://x/y.png" });
    expect(res).toMatchObject({ role: "BUYER" });
    const u = await prisma.user.findUniqueOrThrow({ where: { email: "new@example.com" } });
    expect(u.passwordHash).toBeNull();
    expect(u.role).toBe("BUYER");
    expect(await handleGoogleSignIn({ email: "new@example.com", email_verified: true })).toEqual({ id: u.id, role: "BUYER" });
    expect(await prisma.user.count({ where: { email: "new@example.com" } })).toBe(1);
  });

  it("does not change the role of an existing Google-only user", async () => {
    const s = await prisma.user.create({ data: { email: "sel@example.com", fullName: "Sel", role: "SELLER" } });
    expect(await handleGoogleSignIn({ email: "sel@example.com", email_verified: true })).toEqual({ id: s.id, role: "SELLER" });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: s.id } })).role).toBe("SELLER");
  });
});

describe("jwt/session callbacks", () => {
  it("copies id and role from the authenticated user into token then session", () => {
    const token = jwtCallback({} as { id?: string; role?: "BUYER" | "SELLER" | "ADMIN" }, { id: "u1", role: "SELLER" });
    expect(token).toEqual({ id: "u1", role: "SELLER" });
    const session = sessionCallback({ user: { id: "", role: "BUYER" as const } }, token);
    expect(session.user).toEqual({ id: "u1", role: "SELLER" });
  });

  it("ignores client-supplied role on later calls (no user) and keeps the token intact", () => {
    const token = { id: "u1", role: "BUYER" as const };
    // simulated update() payload merged by client must not change role: callback only reads `user`
    const out = jwtCallback(token, undefined);
    expect(out).toEqual({ id: "u1", role: "BUYER" });
    expect(jwtCallback(token, { role: "ADMIN" })).toEqual({ id: "u1", role: "BUYER" });
  });
});

describe("concurrent first addToCart", () => {
  beforeEach(resetDb);

  it("does not fail when two first adds race for a new user", async () => {
    const { id } = await registerUser({ fullName: "Race User", email: "race@example.com", password: "rahasia123" });
    const v = await prisma.productVariant.findUniqueOrThrow({ where: { sku: "LOKA-TMB-010-OB-600" } });
    const t = await prisma.productVariant.findUniqueOrThrow({ where: { sku: "LOKA-BAG-008-EC-OS" } });
    const results = await Promise.allSettled([addToCart(id, v.id, 1), addToCart(id, t.id, 1), addToCart(id, v.id, 1)]);
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    expect(await prisma.cart.count({ where: { userId: id } })).toBe(1);
    const cart = await getCart(id);
    expect(cart.totalCount).toBe(3);
  });
});
