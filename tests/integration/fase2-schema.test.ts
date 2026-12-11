import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/session", () => ({ requireUser: vi.fn() }));
import { resetDb } from "../setup/db";
import { prisma } from "@/lib/prisma";
import { getSellerStore } from "@/lib/seller-session";

async function makeOrder() {
  const buyer = await prisma.user.findUniqueOrThrow({ where: { email: "buyer@loka.id" } });
  const store = await prisma.store.findUniqueOrThrow({ where: { code: "LKE" } });
  const order = await prisma.order.create({
    data: {
      invoiceNumber: "INV-FASE2-001",
      buyerId: buyer.id,
      storeId: store.id,
      shippingAddressSnapshot: {},
      courierCode: "jne",
      serviceLevel: "REG",
      serviceName: "JNE Reguler",
      subtotalAmount: 100000,
      shippingCost: 10000,
      platformFee: 1000,
      totalAmount: 111000,
      expiredAt: new Date(),
    },
  });
  return { order, store };
}

describe("fase 2 schema", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("wallet balance cannot go negative", async () => {
    await expect(
      prisma.$executeRaw`UPDATE stores SET wallet_balance = -1 WHERE code = 'LKE'`,
    ).rejects.toThrow(/23514|stores_wallet_balance_nonneg/);
  });

  it("one escrow release per order", async () => {
    const { order, store } = await makeOrder();
    const row = {
      storeId: store.id,
      orderId: order.id,
      type: "ESCROW_RELEASE" as const,
      amount: BigInt(100),
      balanceAfter: BigInt(100),
      status: "SUCCESS",
    };
    await prisma.walletTransaction.create({ data: row });
    await expect(prisma.walletTransaction.create({ data: row })).rejects.toMatchObject({ code: "P2002" });
  });

  it("seed has bank details and rating counts", async () => {
    const store = await prisma.store.findUniqueOrThrow({ where: { code: "LKE" } });
    expect(store.bankName).toBe("BCA");
    const p = await prisma.product.findUniqueOrThrow({ where: { slug: "loka-heavyweight-boxy-tee-offwhite" } });
    expect(p.ratingCount).toBe(Math.round(p.soldCount * 0.3));
    expect(p.ratingCount).toBeGreaterThan(0);
  });

  it("getSellerStore resolves a seller and rejects a buyer", async () => {
    const seller = await prisma.user.findUniqueOrThrow({ where: { email: "essentials@loka.id" } });
    const buyer = await prisma.user.findUniqueOrThrow({ where: { email: "buyer@loka.id" } });
    expect((await getSellerStore(seller.id)).code).toBe("LKE");
    await expect(getSellerStore(buyer.id)).rejects.toMatchObject({ code: "NOT_SELLER" });
  });
});
