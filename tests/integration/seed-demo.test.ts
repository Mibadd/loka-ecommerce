import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../setup/db";
import { prisma } from "@/lib/prisma";
import { sellerNet } from "@/lib/wallet";
import { seedDemoData } from "../../prisma/seed-demo";

process.env.MIDTRANS_MODE = "mock";

const NOW = new Date("2026-12-11T05:00:00Z");

describe("seedDemoData", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("creates demo orders per store with consistent wallet, stock and sold counts", async () => {
    // Stock and sold counts right after the catalog seed.
    const before = await prisma.productVariant.findMany({ select: { id: true, stock: true } });
    const soldBefore = new Map((await prisma.product.findMany({ select: { id: true, soldCount: true } })).map((p) => [p.id, p.soldCount]));

    expect(await seedDemoData(prisma, NOW)).toEqual({ created: true });

    const stores = await prisma.store.findMany();
    expect(stores).toHaveLength(3);
    for (const store of stores) {
      const orders = await prisma.order.findMany({ where: { storeId: store.id } });
      const count = (s: string) => orders.filter((o) => o.status === s).length;
      expect(count("COMPLETED")).toBeGreaterThanOrEqual(2);
      expect(count("SHIPPED")).toBe(1);
      expect(count("PAID")).toBe(1);
      expect(orders.every((o) => o.buyerNote === "Pesanan demo LOKA")).toBe(true);

      const ledger = await prisma.walletTransaction.findMany({ where: { storeId: store.id } });
      const ledgerSum = ledger.reduce((s, r) => s + Number(r.amount), 0);
      const netSum = orders.filter((o) => o.status === "COMPLETED").reduce((s, o) => s + sellerNet(o).net, 0);
      const fresh = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
      expect(Number(fresh.walletBalance)).toBe(ledgerSum);
      expect(ledgerSum).toBe(netSum);
      expect(netSum).toBeGreaterThan(0);
    }

    const productOf = new Map((await prisma.productVariant.findMany({ select: { id: true, productId: true } })).map((v) => [v.id, v.productId]));
    const items = await prisma.orderItem.findMany({ include: { order: true } });
    const live = items.filter((i) => i.order.status !== "CANCELLED");
    for (const v of before) {
      const used = live.filter((i) => i.variantId === v.id).reduce((s, i) => s + i.quantity, 0);
      const now = await prisma.productVariant.findUniqueOrThrow({ where: { id: v.id } });
      expect(now.stock).toBe(v.stock - used);
    }
    for (const [productId, sold] of soldBefore) {
      const done = items
        .filter((i) => productOf.get(i.variantId) === productId && i.order.status === "COMPLETED")
        .reduce((s, i) => s + i.quantity, 0);
      expect((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).soldCount).toBe(sold + done);
    }
  });

  it("is idempotent", async () => {
    await seedDemoData(prisma, NOW);
    const n = await prisma.order.count();
    expect(n).toBeGreaterThan(0);
    expect(await seedDemoData(prisma, NOW)).toEqual({ created: false });
    expect(await prisma.order.count()).toBe(n);
  });

  it("is idempotent per store and completes stores that were left unseeded", async () => {
    expect(await seedDemoData(prisma, NOW, { storeCodes: ["LKE"] })).toEqual({ created: true });
    const stores = await prisma.store.findMany();
    const countFor = (storeId: string) => prisma.order.count({ where: { storeId, buyerNote: "Pesanan demo LOKA" } });
    const lke = stores.find((s) => s.code === "LKE")!;
    const lkeBefore = await countFor(lke.id);
    expect(lkeBefore).toBe(4);
    for (const s of stores.filter((x) => x.code !== "LKE")) expect(await countFor(s.id)).toBe(0);

    expect(await seedDemoData(prisma, NOW)).toEqual({ created: true });
    expect(await countFor(lke.id)).toBe(lkeBefore);
    for (const s of stores.filter((x) => x.code !== "LKE")) expect(await countFor(s.id)).toBe(4);
    expect(await seedDemoData(prisma, NOW)).toEqual({ created: false });
  });

  it("restores the buyer's cart exactly and leaves no demo lines", async () => {
    const buyer = await prisma.user.findUniqueOrThrow({ where: { email: "buyer@loka.id" } });
    const variant = await prisma.productVariant.findFirstOrThrow({ orderBy: { sku: "desc" } });
    const cart = await prisma.cart.upsert({ where: { userId: buyer.id }, create: { userId: buyer.id }, update: {} });
    await prisma.cartItem.create({ data: { cartId: cart.id, variantId: variant.id, quantity: 2, isSelected: false } });

    await seedDemoData(prisma, NOW);
    const items = await prisma.cartItem.findMany({ where: { cartId: cart.id } });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ variantId: variant.id, quantity: 2, isSelected: false });
  });
});
