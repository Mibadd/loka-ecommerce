import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../setup/db";
import { prisma } from "@/lib/prisma";
import { addToCart, getCart, removeCartItem, setStoreSelection, updateCartItem } from "@/lib/cart";
import { registerUser } from "@/lib/users";

let userId: string;
const variant = (sku: string) => prisma.productVariant.findUniqueOrThrow({ where: { sku }, include: { product: { include: { store: true } } } });

describe("cart service", () => {
  beforeEach(async () => {
    await resetDb();
    userId = (await prisma.user.findUniqueOrThrow({ where: { email: "buyer@loka.id" } })).id;
  });

  it("returns an empty view when no cart exists", async () => {
    expect(await getCart(userId)).toEqual({ groups: [], selectedSubtotal: 0, selectedCount: 0, totalCount: 0 });
  });

  it("merges repeated adds into one line", async () => {
    const m = await variant("LOKA-TEE-001-OW-M");
    await addToCart(userId, m.id, 2);
    const cart = await addToCart(userId, m.id, 3);
    const lines = cart.groups.flatMap((g) => g.items);
    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBe(5);
    expect(lines[0].variantLabel).toBe(`${m.color} / ${m.size}`);
    expect(lines[0].unitPrice).toBe(m.price);
    expect(cart.selectedSubtotal).toBe(m.price * 5);
    expect(cart.selectedCount).toBe(5);
  });

  it("caps quantity at stock", async () => {
    const t = await variant("LOKA-TMB-010-OB-600");
    const cart = await addToCart(userId, t.id, 999);
    expect(cart.groups[0].items[0].quantity).toBe(70);
    const again = await addToCart(userId, t.id, 5);
    expect(again.groups[0].items[0].quantity).toBe(70);
  });

  it("groups by store", async () => {
    const tee = await variant("LOKA-TEE-001-OW-M");
    const tote = await variant("LOKA-BAG-008-EC-OS");
    expect(tee.product.store.code).toBe("LKE");
    expect(tote.product.store.code).toBe("RCL");
    const cart = await addToCart(userId, tee.id, 1).then(() => addToCart(userId, tote.id, 1));
    expect(cart.groups).toHaveLength(2);
    expect(cart.groups.map((g) => g.store.id).sort()).toEqual([tee.product.storeId, tote.product.storeId].sort());
  });

  it("orders groups by most recent add", async () => {
    const tee = await variant("LOKA-TEE-001-OW-M");
    const tote = await variant("LOKA-BAG-008-EC-OS");
    await addToCart(userId, tee.id, 1);
    let cart = await addToCart(userId, tote.id, 1);
    expect(cart.groups.map((g) => g.store.id)).toEqual([tote.product.storeId, tee.product.storeId]);
    const other = await variant("LOKA-TEE-001-OW-L");
    cart = await addToCart(userId, other.id, 1);
    expect(cart.groups[0].store.id).toBe(tee.product.storeId);
  });

  it("setStoreSelection excludes a store from the subtotal", async () => {
    const tee = await variant("LOKA-TEE-001-OW-M");
    const tote = await variant("LOKA-BAG-008-EC-OS");
    await addToCart(userId, tee.id, 1);
    await addToCart(userId, tote.id, 2);
    const cart = await setStoreSelection(userId, tee.product.storeId, false);
    expect(cart.selectedSubtotal).toBe(tote.price * 2);
    expect(cart.selectedCount).toBe(2);
    expect(cart.totalCount).toBe(3);
  });

  it("flags inactive variants unavailable and unselected", async () => {
    const tee = await variant("LOKA-TEE-001-OW-M");
    await addToCart(userId, tee.id, 2);
    await prisma.productVariant.update({ where: { id: tee.id }, data: { isActive: false } });
    const cart = await getCart(userId);
    const line = cart.groups[0].items[0];
    expect(line.isAvailable).toBe(false);
    expect(line.isSelected).toBe(false);
    expect(cart.selectedSubtotal).toBe(0);
    const sel = await updateCartItem(userId, line.id, { isSelected: true });
    expect(sel.groups[0].items[0].isSelected).toBe(false);
  });

  it("rejects adding a zero-stock or inactive variant with OUT_OF_STOCK", async () => {
    const tee = await variant("LOKA-TEE-001-OW-S");
    await prisma.productVariant.update({ where: { id: tee.id }, data: { stock: 0 } });
    await expect(addToCart(userId, tee.id, 1)).rejects.toMatchObject({ code: "OUT_OF_STOCK" });
    const xl = await variant("LOKA-TEE-001-OW-XL");
    await prisma.productVariant.update({ where: { id: xl.id }, data: { isActive: false } });
    await expect(addToCart(userId, xl.id, 1)).rejects.toMatchObject({ code: "OUT_OF_STOCK" });
  });

  it("updateCartItem caps at stock and rejects quantity < 1", async () => {
    const t = await variant("LOKA-TMB-010-OB-600");
    const line = (await addToCart(userId, t.id, 1)).groups[0].items[0];
    const cart = await updateCartItem(userId, line.id, { quantity: 500 });
    expect(cart.groups[0].items[0].quantity).toBe(70);
    await expect(updateCartItem(userId, line.id, { quantity: 0 })).rejects.toMatchObject({ code: "INVALID_QUANTITY", status: 422 });
  });

  it("removeCartItem removes own line and returns NOT_FOUND for others'", async () => {
    const t = await variant("LOKA-TMB-010-OB-600");
    const line = (await addToCart(userId, t.id, 1)).groups[0].items[0];
    const other = await registerUser({ fullName: "Orang Lain", email: "other@example.com", password: "rahasia123" });
    await expect(removeCartItem(other.id, line.id)).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    await expect(updateCartItem(other.id, line.id, { quantity: 2 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const cart = await removeCartItem(userId, line.id);
    expect(cart.totalCount).toBe(0);
    expect(cart.groups).toHaveLength(0);
  });
});
