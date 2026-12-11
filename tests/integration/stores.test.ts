import { beforeEach, describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { resetDb } from "../setup/db";
import { prisma } from "@/lib/prisma";
import { openStore, updateStoreSettings } from "@/lib/stores";
import { addToCart } from "@/lib/cart";
import { createCheckout } from "@/lib/checkout";
import { registerUser } from "@/lib/users";

const base = { name: "Toko Kopi Senja", slug: "toko-kopi-senja", province: "DKI Jakarta", city: "Jakarta Selatan" };

async function newUser(email = "baru@example.com") {
  const u = await registerUser({ email, password: "Passw0rd!x", fullName: "Orang Baru" });
  return u.id;
}

describe("stores service", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("opens a store and promotes the user to SELLER", async () => {
    const userId = await newUser();
    const store = await openStore(userId, base);
    expect(store.code).toBe("TKS");
    expect(store.tier).toBe("REGULAR");
    expect(store.ownerId).toBe(userId);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).role).toBe("SELLER");
  });

  it("rejects a second store for the same user", async () => {
    const userId = await newUser();
    await openStore(userId, base);
    await expect(openStore(userId, { ...base, slug: "lain" })).rejects.toMatchObject({ code: "ALREADY_SELLER", status: 409 });
  });

  it("rejects a taken slug", async () => {
    const userId = await newUser();
    await expect(openStore(userId, { ...base, slug: "loka-essentials-official" })).rejects.toMatchObject({
      code: "SLUG_TAKEN",
      status: 409,
    });
  });

  it("gives a distinct code when the initials are taken", async () => {
    const a = await newUser("a@example.com");
    const b = await newUser("b@example.com");
    await openStore(a, base);
    const second = await openStore(b, { ...base, slug: "toko-kopi-senja-2" });
    expect(second.code).toBe("TKA");
  });

  it("validates settings", async () => {
    const userId = await newUser();
    const store = await openStore(userId, base);
    const ok = {
      name: "Toko Kopi Senja",
      description: null,
      province: "DKI Jakarta",
      city: "Jakarta Selatan",
      operatingHours: "09.00 - 17.00",
      logoUrl: null,
      bannerUrl: null,
      bankName: null,
      bankAccountNumber: null,
      bankAccountName: null,
    };
    await expect(updateStoreSettings(store.id, { ...ok, logoUrl: "https://evil.com/x.png" })).rejects.toBeInstanceOf(ZodError);
    await expect(updateStoreSettings(store.id, { ...ok, bankName: "BCA" })).rejects.toBeInstanceOf(ZodError);
    const saved = await updateStoreSettings(store.id, {
      ...ok,
      logoUrl: "/uploads/2026/12/a.png",
      bankName: "BCA",
      bankAccountNumber: "1234567890",
      bankAccountName: "Orang Baru",
    });
    expect(saved.logoUrl).toBe("/uploads/2026/12/a.png");
    expect(saved.bankName).toBe("BCA");
  });
});

describe("own-store guard", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("blocks addToCart on the seller's own variant", async () => {
    const owner = await prisma.user.findUniqueOrThrow({ where: { email: "essentials@loka.id" } });
    const v = await prisma.productVariant.findUniqueOrThrow({ where: { sku: "LOKA-TEE-001-OW-M" } });
    await expect(addToCart(owner.id, v.id, 1)).rejects.toMatchObject({ code: "OWN_STORE", status: 400 });
  });

  it("blocks createCheckout when a selected line is from the buyer's own store", async () => {
    const buyer = await prisma.user.findUniqueOrThrow({ where: { email: "buyer@loka.id" } });
    const v = await prisma.productVariant.findUniqueOrThrow({
      where: { sku: "LOKA-TEE-001-OW-M" },
      include: { product: true },
    });
    await addToCart(buyer.id, v.id, 1);
    // The buyer opens a store afterwards; the existing line now belongs to a store they own.
    await prisma.store.update({ where: { id: v.product.storeId }, data: { ownerId: buyer.id } });
    const address = await prisma.address.findFirstOrThrow({ where: { userId: buyer.id } });
    await expect(
      createCheckout(buyer.id, { addressId: address.id, shipping: {} } as never),
    ).rejects.toMatchObject({ code: "OWN_STORE", status: 400 });
  });
});
