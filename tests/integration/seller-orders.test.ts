import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../setup/db";
import { prisma } from "@/lib/prisma";
import { addToCart } from "@/lib/cart";
import { createCheckout } from "@/lib/checkout";
import { transitionPayment } from "@/lib/payments";
import { acceptOrder, rejectOrder, shipOrder, SELLER_RESPONSE_MS } from "@/lib/fulfillment";
import { sellerNet } from "@/lib/wallet";
import { getOrderForUser } from "@/lib/orders";
import { isDemoMode } from "@/lib/demo";
import { AUTO_COMPLETE_MS, confirmReceived } from "@/lib/fulfillment";
import { getSellerOrder, listSellerOrders, parseSellerOrderTab, SELLER_ORDER_TABS } from "@/lib/seller-orders";

process.env.MIDTRANS_MODE = "mock";

const HOUR = 3600_000;
const T = new Date("2026-12-10T00:00:00Z");
let buyerId: string;
let lkeId: string;
let kduId: string;

async function checkout(sku = "LOKA-TEE-001-OW-M", qty = 2, storeCode = "LKE") {
  const addressId = (await prisma.address.findFirstOrThrow({ where: { userId: buyerId, isDefault: true } })).id;
  const store = await prisma.store.findUniqueOrThrow({ where: { code: storeCode } });
  const v = await prisma.productVariant.findUniqueOrThrow({ where: { sku } });
  await addToCart(buyerId, v.id, qty);
  const co = await createCheckout(buyerId, { addressId, shipping: { [store.id]: { courierCode: "jne", service: "REG" } } });
  return co.paymentId;
}
async function paidOrder(sku?: string, qty?: number, storeCode?: string) {
  const paymentId = await checkout(sku, qty, storeCode);
  await prisma.$transaction((tx) =>
    transitionPayment(tx, paymentId, { payment: "SETTLEMENT", order: "PAID" }, "test", { paidAt: T }, T),
  );
  return prisma.order.findFirstOrThrow({ where: { paymentId } });
}
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

describe("seller orders", () => {
  beforeEach(async () => {
    await resetDb();
    buyerId = (await prisma.user.findUniqueOrThrow({ where: { email: "buyer@loka.id" } })).id;
    lkeId = (await prisma.store.findUniqueOrThrow({ where: { code: "LKE" } })).id;
    kduId = (await prisma.store.findUniqueOrThrow({ where: { code: "KDU" } })).id;
  });

  it("parses tabs with a default of new", () => {
    expect(parseSellerOrderTab("ready")).toBe("ready");
    expect(parseSellerOrderTab("bogus")).toBe("new");
    expect(parseSellerOrderTab(undefined)).toBe("new");
    expect(parseSellerOrderTab(["ready"])).toBe("new");
  });

  it("labels the first tab Perlu Diproses", () => {
    expect(SELLER_ORDER_TABS[0]).toEqual({ value: "new", label: "Perlu Diproses" });
  });

  it("lists the new tab oldest payment first, other tabs newest first", async () => {
    const a = await paidOrder();
    const b = await paidOrder();
    await prisma.order.update({ where: { id: a.id }, data: { paidAt: new Date(T.getTime() + 5 * HOUR), createdAt: new Date(T.getTime() + HOUR) } });
    await prisma.order.update({ where: { id: b.id }, data: { paidAt: T, createdAt: T } });
    const now = new Date(T.getTime() + 6 * HOUR);
    expect(ids(await listSellerOrders(lkeId, "new", now))).toEqual([b.id, a.id]);
  });

  it("maps tabs to statuses", async () => {
    const a = await paidOrder();
    const now = new Date(T.getTime() + HOUR);
    expect(ids(await listSellerOrders(lkeId, "new", now))).toEqual([a.id]);
    expect(await listSellerOrders(lkeId, "ready", now)).toHaveLength(0);
    await acceptOrder(lkeId, a.id, now);
    expect(await listSellerOrders(lkeId, "new", now)).toHaveLength(0);
    expect(ids(await listSellerOrders(lkeId, "ready", now))).toEqual([a.id]);
    await shipOrder(lkeId, a.id, { simulatePickup: true }, now);
    expect(ids(await listSellerOrders(lkeId, "shipped", now))).toEqual([a.id]);
    expect(await listSellerOrders(lkeId, "completed", now)).toHaveLength(0);
  });

  it("lists a paid cancelled order under cancelled, but not an unpaid one", async () => {
    const a = await paidOrder();
    const now = new Date(T.getTime() + HOUR);
    await rejectOrder(lkeId, a.id, { reason: "OUT_OF_STOCK" }, now);
    expect(ids(await listSellerOrders(lkeId, "cancelled", now))).toEqual([a.id]);
    // An expired checkout never reached the seller.
    const b = await paidOrder("LOKA-TEE-001-OW-M", 1);
    await prisma.order.update({ where: { id: b.id }, data: { status: "CANCELLED", paidAt: null } });
    expect(ids(await listSellerOrders(lkeId, "cancelled", now))).toEqual([a.id]);
  });

  it("never shows pending or expired orders in any tab", async () => {
    const pendingPay = await checkout();
    const pending = await prisma.order.findFirstOrThrow({ where: { paymentId: pendingPay } });
    expect(pending.status).toBe("PENDING_PAYMENT");
    const expiredPay = await checkout("LOKA-TEE-001-OW-M", 1);
    await prisma.$transaction((tx) =>
      transitionPayment(tx, expiredPay, { payment: "EXPIRED", order: "EXPIRED" }, "test"),
    );
    for (const tab of ["new", "ready", "shipped", "completed", "cancelled"] as const) {
      expect(await listSellerOrders(lkeId, tab, new Date(T.getTime() + HOUR))).toHaveLength(0);
    }
  });

  it("applies due time rules before listing", async () => {
    const a = await paidOrder();
    const late = new Date(T.getTime() + SELLER_RESPONSE_MS + HOUR);
    expect(await listSellerOrders(lkeId, "new", late)).toHaveLength(0);
    expect(ids(await listSellerOrders(lkeId, "cancelled", late))).toEqual([a.id]);
  });

  it("scopes detail to the store", async () => {
    const a = await paidOrder();
    await expect(getSellerOrder(kduId, a.id, T)).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    await expect(getSellerOrder(lkeId, "not-a-uuid", T)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getSellerOrder(lkeId, a.id, T)).resolves.toMatchObject({ id: a.id });
  });

  it("computes money.net like sellerNet and respondBy = paidAt + 48h", async () => {
    const a = await paidOrder();
    const d = await getSellerOrder(lkeId, a.id, new Date(T.getTime() + HOUR));
    const expected = sellerNet(a);
    expect(d.money).toEqual({
      subtotal: a.subtotalAmount,
      storeDiscount: a.storeDiscount,
      platformFee: expected.fee,
      net: expected.net,
    });
    expect(d.respondBy).toBe(new Date(T.getTime() + SELLER_RESPONSE_MS).toISOString());
    expect(d.canAccept).toBe(true);
    expect(d.canShip).toBe(false);
    expect(d.items.length).toBeGreaterThan(0);
  });

  it("has no respondBy once accepted and exposes tracking after shipping", async () => {
    const a = await paidOrder();
    const now = new Date(T.getTime() + HOUR);
    await acceptOrder(lkeId, a.id, now);
    let d = await getSellerOrder(lkeId, a.id, now);
    expect(d.respondBy).toBeNull();
    expect(d.canShip).toBe(true);
    expect(d.tracking).toBeNull();
    await shipOrder(lkeId, a.id, { trackingNumber: "JNE12345678" }, now);
    d = await getSellerOrder(lkeId, a.id, now);
    expect(d.canShip).toBe(false);
    expect(d.tracking?.trackingNumber).toBe("JNE12345678");
    expect(d.tracking?.events.length).toBeGreaterThan(0);
  });
  describe("buyer order detail", () => {
    it("exposes cancelReason, refundAmount and the history note for a rejected paid order", async () => {
      const a = await paidOrder();
      const now = new Date(T.getTime() + HOUR);
      await rejectOrder(lkeId, a.id, { reason: "OUT_OF_STOCK" }, now);
      const d = await getOrderForUser(buyerId, a.id, now);
      expect(d.status).toBe("CANCELLED");
      expect(d.cancelReason).toBe("Stok habis");
      expect(d.refundAmount).toBe(d.total);
      expect(d.statusHistory.at(-1)?.note).toMatch(/dikembalikan ke pembeli \(simulasi\)/);
    });

    it("has no cancelReason or refundAmount on an active order", async () => {
      const a = await paidOrder();
      const d = await getOrderForUser(buyerId, a.id, new Date(T.getTime() + HOUR));
      expect(d.cancelReason).toBeNull();
      expect(d.refundAmount).toBe(0);
    });

    it("has no tracking before shipping and cannot be confirmed while PAID", async () => {
      const a = await paidOrder();
      const d = await getOrderForUser(buyerId, a.id, new Date(T.getTime() + HOUR));
      expect(d.status).toBe("PAID");
      expect(d.tracking).toBeNull();
      expect(d.canConfirm).toBe(false);
      expect(d.autoCompleteAt).toBeNull();
    });

    it("hides tracking events in the future and allows confirming when SHIPPED", async () => {
      const a = await paidOrder();
      const now = new Date(T.getTime() + HOUR);
      await acceptOrder(lkeId, a.id, now);
      await shipOrder(lkeId, a.id, { simulatePickup: true }, now);
      const shipment = await prisma.shipment.findUniqueOrThrow({ where: { orderId: a.id } });
      const all = shipment.trackingHistory as unknown as { at: string }[];
      expect(all).toHaveLength(4);
      const between = new Date((Date.parse(all[1].at) + Date.parse(all[2].at)) / 2);
      const d = await getOrderForUser(buyerId, a.id, between);
      expect(d.status).toBe("SHIPPED");
      expect(d.tracking?.events).toHaveLength(2);
      expect(d.tracking?.events[0].at).toBe(all[1].at); // newest first
      expect(d.tracking?.trackingNumber).toBe(shipment.trackingNumber);
      expect(d.canConfirm).toBe(true);
      expect(d.autoCompleteAt).toBeNull();
    });

    it("sets autoCompleteAt only when DELIVERED, and the seller shipped tab includes it", async () => {
      const a = await paidOrder();
      const now = new Date(T.getTime() + HOUR);
      await acceptOrder(lkeId, a.id, now);
      await shipOrder(lkeId, a.id, { simulatePickup: true }, now);
      const planned = (await prisma.shipment.findUniqueOrThrow({ where: { orderId: a.id } })).plannedDeliveryAt!;
      const after = new Date(planned.getTime() + HOUR);
      const d = await getOrderForUser(buyerId, a.id, after);
      expect(d.status).toBe("DELIVERED");
      expect(d.canConfirm).toBe(true);
      expect(d.autoCompleteAt).toBe(new Date(planned.getTime() + AUTO_COMPLETE_MS).toISOString());
      expect(d.tracking?.events).toHaveLength(4);
      expect(ids(await listSellerOrders(lkeId, "shipped", after))).toEqual([a.id]);
    });

    it("cannot be confirmed once COMPLETED, and demo reflects isDemoMode", async () => {
      const a = await paidOrder();
      const now = new Date(T.getTime() + HOUR);
      await acceptOrder(lkeId, a.id, now);
      await shipOrder(lkeId, a.id, { simulatePickup: true }, now);
      await confirmReceived(buyerId, a.id, now);
      const d = await getOrderForUser(buyerId, a.id, now);
      expect(d.status).toBe("COMPLETED");
      expect(d.canConfirm).toBe(false);
      expect(d.autoCompleteAt).toBeNull();
      expect(d.demo).toBe(isDemoMode());
    });
  });
});
