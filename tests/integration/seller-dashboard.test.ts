import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../setup/db";
import { prisma } from "@/lib/prisma";
import { addToCart } from "@/lib/cart";
import { createCheckout } from "@/lib/checkout";
import { transitionPayment } from "@/lib/payments";
import { acceptOrder, confirmReceived, shipOrder, SELLER_RESPONSE_MS } from "@/lib/fulfillment";
import { getWalletSummary } from "@/lib/wallet";
import { getSellerDashboard } from "@/lib/seller-dashboard";

process.env.MIDTRANS_MODE = "mock";

const HOUR = 3600_000;
const T = new Date("2026-12-10T00:00:00Z");
const NOW = new Date(T.getTime() + HOUR);
let buyerId: string;
let lkeId: string;

async function paidOrder(sku: string, paidAt: Date) {
  const addressId = (await prisma.address.findFirstOrThrow({ where: { userId: buyerId, isDefault: true } })).id;
  const v = await prisma.productVariant.findUniqueOrThrow({ where: { sku } });
  await addToCart(buyerId, v.id, 1);
  const co = await createCheckout(buyerId, { addressId, shipping: { [lkeId]: { courierCode: "jne", service: "REG" } } });
  await prisma.$transaction((tx) =>
    transitionPayment(tx, co.paymentId, { payment: "SETTLEMENT", order: "PAID" }, "test", { paidAt }, paidAt),
  );
  return prisma.order.findFirstOrThrow({ where: { paymentId: co.paymentId } });
}

describe("seller dashboard", () => {
  beforeEach(async () => {
    await resetDb();
    buyerId = (await prisma.user.findUniqueOrThrow({ where: { email: "buyer@loka.id" } })).id;
    lkeId = (await prisma.store.findUniqueOrThrow({ where: { code: "LKE" } })).id;
  });

  it("summarises counts, net, nearest deadline and low stock", async () => {
    const paid = await paidOrder("LOKA-TEE-001-OW-M", T);
    const proc = await paidOrder("LOKA-TEE-001-OW-M", new Date(T.getTime() + 600_000));
    await acceptOrder(lkeId, proc.id, NOW);
    const done = await paidOrder("LOKA-TEE-001-OW-M", new Date(T.getTime() + 1_200_000));
    await acceptOrder(lkeId, done.id, NOW);
    await shipOrder(lkeId, done.id, { simulatePickup: true }, NOW);
    await confirmReceived(buyerId, done.id, NOW);

    const v = await prisma.productVariant.findUniqueOrThrow({ where: { sku: "LOKA-TEE-001-OW-M" } });
    await prisma.productVariant.update({ where: { id: v.id }, data: { stock: 3 } });

    const d = await getSellerDashboard(lkeId, NOW);
    expect(d.toProcess.count).toBe(1);
    expect(d.toProcess.nearestRespondBy).toBe(new Date(T.getTime() + SELLER_RESPONSE_MS).toISOString());
    expect(d.readyToShip).toBe(1);
    expect(d.ordersThisMonth).toBe(3);

    const doneRow = await prisma.order.findUniqueOrThrow({ where: { id: done.id } });
    const gross = doneRow.subtotalAmount - doneRow.storeDiscount;
    expect(d.netThisMonth).toBe(gross - doneRow.platformFee);
    const w = await getWalletSummary(lkeId);
    expect(d.available).toBe(w.available);
    expect(d.held).toBe(w.held);

    expect(d.actionOrders.map((o) => o.id)).toEqual([paid.id, proc.id]);
    expect(d.lowStock.find((l) => l.productId === v.productId)?.stock).toBe(3);
    expect(d.lowStock.length).toBeLessThanOrEqual(5);
  });

  it("nearestRespondBy is the minimum deadline, not the oldest order's", async () => {
    await paidOrder("LOKA-TEE-001-OW-M", T);
    const newer = await paidOrder("LOKA-TEE-001-OW-M", new Date(T.getTime() + 600_000));
    const earlier = new Date(T.getTime() + 10 * HOUR);
    await prisma.order.update({ where: { id: newer.id }, data: { respondBy: earlier } });
    const d = await getSellerDashboard(lkeId, NOW);
    expect(d.toProcess.count).toBe(2);
    expect(d.toProcess.nearestRespondBy).toBe(earlier.toISOString());
  });

  it("excludes ledger rows and orders outside the WIB month", async () => {
    await paidOrder("LOKA-TEE-001-OW-M", T);
    const later = new Date("2027-01-15T00:00:00Z");
    const d = await getSellerDashboard(lkeId, later);
    expect(d.ordersThisMonth).toBe(0);
    expect(d.netThisMonth).toBe(0);
  });
});
