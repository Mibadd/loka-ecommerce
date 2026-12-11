import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../setup/db";
import { prisma } from "@/lib/prisma";
import { addToCart } from "@/lib/cart";
import { createCheckout, type ShippingChoice } from "@/lib/checkout";
import { transitionPayment } from "@/lib/payments";
import { getOrderForUser, listOrders, parseOrderTab } from "@/lib/orders";

process.env.MIDTRANS_MODE = "mock";

const REG: ShippingChoice = { courierCode: "jne", service: "REG" };
let buyerId: string;
let paymentId: string;

async function makeCheckout() {
  const addressId = (await prisma.address.findFirstOrThrow({ where: { userId: buyerId, isDefault: true } })).id;
  const lke = await prisma.store.findUniqueOrThrow({ where: { code: "LKE" } });
  const rcl = await prisma.store.findUniqueOrThrow({ where: { code: "RCL" } });
  const tee = await prisma.productVariant.findUniqueOrThrow({ where: { sku: "LOKA-TEE-001-OW-M" } });
  const tote = await prisma.productVariant.findUniqueOrThrow({ where: { sku: "LOKA-BAG-008-EC-OS" } });
  await addToCart(buyerId, tee.id, 2);
  await addToCart(buyerId, tote.id, 1);
  return createCheckout(buyerId, { addressId, shipping: { [lke.id]: REG, [rcl.id]: REG } });
}

const move = (payment: "SETTLEMENT" | "EXPIRED", order: "PAID" | "EXPIRED") =>
  prisma.$transaction((tx) => transitionPayment(tx, paymentId, { payment, order }, "test"));

describe("orders", () => {
  beforeEach(async () => {
    await resetDb();
    buyerId = (await prisma.user.findUniqueOrThrow({ where: { email: "buyer@loka.id" } })).id;
    paymentId = (await makeCheckout()).paymentId;
  });

  it("lists new orders under unpaid, newest first, with item summary", async () => {
    const list = await listOrders(buyerId, "unpaid");
    expect(list).toHaveLength(2);
    expect(list.every((o) => o.status === "PENDING_PAYMENT" && o.paymentId === paymentId)).toBe(true);
    expect(list[0].createdAt.getTime()).toBeGreaterThanOrEqual(list[1].createdAt.getTime());
    const lke = list.find((o) => o.invoiceNumber.includes("/LKE/"))!;
    expect(lke.storeName).toBeTruthy();
    expect(lke.itemCount).toBe(1);
    expect(lke.firstItem).toMatchObject({ quantity: 2 });
    expect(await listOrders(buyerId, "processing")).toHaveLength(0);
  });

  it("moves to processing after settlement", async () => {
    await move("SETTLEMENT", "PAID");
    expect(await listOrders(buyerId, "unpaid")).toHaveLength(0);
    const processing = await listOrders(buyerId, "processing");
    expect(processing).toHaveLength(2);
    expect(processing.every((o) => o.status === "PAID")).toBe(true);
  });

  it("moves to cancelled after expiry", async () => {
    await move("EXPIRED", "EXPIRED");
    expect(await listOrders(buyerId, "unpaid")).toHaveLength(0);
    expect(await listOrders(buyerId, "cancelled")).toHaveLength(2);
  });

  it("does not list another user's orders", async () => {
    const other = await prisma.user.create({ data: { email: "x@example.com", fullName: "X Y", role: "BUYER" } });
    expect(await listOrders(other.id, "unpaid")).toHaveLength(0);
  });

  it("returns order detail for the owner", async () => {
    const [first] = await listOrders(buyerId, "unpaid");
    const d = await getOrderForUser(buyerId, first.id);
    expect(d.id).toBe(first.id);
    expect(d.paymentId).toBe(paymentId);
    expect(d.items.length).toBeGreaterThan(0);
    expect(d.address).toMatchObject({ city: "Jakarta Barat" });
    expect(d.courierName).toBeTruthy();
    expect(d.serviceName).toBeTruthy();
    expect(d.subtotal + d.shippingCost - d.storeDiscount - d.platformDiscount - d.shippingDiscount).toBe(d.total);
    expect(d.statusHistory[0]).toMatchObject({ status: "PENDING_PAYMENT" });
    expect(d.storeName).toBeTruthy();
  });

  it("NOT_FOUND for another user or a malformed id", async () => {
    const [first] = await listOrders(buyerId, "unpaid");
    const other = await prisma.user.create({ data: { email: "y@example.com", fullName: "Y Z", role: "BUYER" } });
    await expect(getOrderForUser(other.id, first.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getOrderForUser(buyerId, "not-a-uuid")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("parseOrderTab falls back to unpaid", () => {
    expect(parseOrderTab("shipped")).toBe("shipped");
    expect(parseOrderTab("bogus")).toBe("unpaid");
    expect(parseOrderTab(undefined)).toBe("unpaid");
    expect(parseOrderTab(["completed"])).toBe("unpaid");
  });
});
