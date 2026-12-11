import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/midtrans/client", async (orig) => {
  const actual = await orig<typeof import("@/lib/midtrans/client")>();
  return { ...actual, createSnapTransaction: vi.fn(actual.createSnapTransaction) };
});

import { resetDb } from "../setup/db";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { addToCart, getCart } from "@/lib/cart";
import { createAddress } from "@/lib/addresses";
import { createSnapTransaction } from "@/lib/midtrans/client";
import { buildCheckoutQuote, checkoutInputSchema, createCheckout, type ShippingChoice } from "@/lib/checkout";

process.env.MIDTRANS_MODE = "mock";

const snapMock = vi.mocked(createSnapTransaction);
const REG: ShippingChoice = { courierCode: "jne", service: "REG" };

let buyerId: string;
let addressId: string;
let lkeId: string;
let rclId: string;

const variant = (sku: string) =>
  prisma.productVariant.findUniqueOrThrow({ where: { sku }, include: { product: { include: { store: true } } } });
const stockOf = async (sku: string) => (await prisma.productVariant.findUniqueOrThrow({ where: { sku } })).stock;
const usedCount = async (code: string) => (await prisma.voucher.findUniqueOrThrow({ where: { code } })).usedCount;

const otherAddress = {
  label: "Kantor",
  recipientName: "Siti Aminah",
  phone: "081298765432",
  province: "Jawa Barat",
  city: "Bandung",
  district: "Coblong",
  postalCode: "40132",
  fullAddress: "Jl. Dago No. 1",
};

async function makeBuyer(email: string): Promise<{ id: string; addressId: string }> {
  const u = await prisma.user.create({ data: { email, fullName: "Siti Aminah", role: "BUYER" } });
  const a = await createAddress(u.id, otherAddress);
  return { id: u.id, addressId: a.id };
}

async function expectAppError(p: Promise<unknown>, code: string): Promise<AppError> {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(AppError);
  expect((err as AppError).code).toBe(code);
  return err as AppError;
}

describe("checkout", () => {
  beforeEach(async () => {
    await resetDb();
    snapMock.mockClear();
    buyerId = (await prisma.user.findUniqueOrThrow({ where: { email: "buyer@loka.id" } })).id;
    addressId = (await prisma.address.findFirstOrThrow({ where: { userId: buyerId, isDefault: true } })).id;
    lkeId = (await prisma.store.findUniqueOrThrow({ where: { code: "LKE" } })).id;
    rclId = (await prisma.store.findUniqueOrThrow({ where: { code: "RCL" } })).id;
  });

  it("happy path: one payment, one order per store, stock reserved, cart cleared", async () => {
    const teeM = await variant("LOKA-TEE-001-OW-M");
    const tote = await variant("LOKA-BAG-008-EC-OS");
    await addToCart(buyerId, teeM.id, 2);
    await addToCart(buyerId, tote.id, 1);
    const input = { addressId, shipping: { [lkeId]: REG, [rclId]: REG } };

    const quote = await buildCheckoutQuote(buyerId, input);
    expect(quote.errors).toEqual([]);
    expect(quote.groups).toHaveLength(2);
    expect(quote.groups.every((g) => g.priced !== null && g.selectedShipping !== null)).toBe(true);
    // Quote and checkout plan store groups in the same order (store id).
    expect(quote.groups.map((g) => g.store.id)).toEqual([lkeId, rclId].sort());

    const before = Date.now();
    const res = await createCheckout(buyerId, input);
    expect(res.midtransOrderId).toMatch(/^PAY-\d{8}-0001-[0-9A-F]{4}$/);
    expect(res.snapToken.startsWith("mock-")).toBe(true);

    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: res.paymentId },
      include: { orders: { include: { items: true, store: true } } },
    });
    expect(payment.buyerId).toBe(buyerId);
    expect(payment.status).toBe("PENDING");
    expect(payment.snapToken).toBe(res.snapToken);
    expect(payment.orders).toHaveLength(2);
    expect(payment.orders.every((o) => o.status === "PENDING_PAYMENT")).toBe(true);
    const sumTotals = payment.orders.reduce((s, o) => s + o.totalAmount, 0);
    expect(Number(payment.grossAmount)).toBe(sumTotals);
    expect(Number(payment.grossAmount)).toBe(quote.grandTotal);
    const expiresIn = payment.expiredAt.getTime() - before;
    expect(Math.abs(expiresIn - 24 * 3600 * 1000)).toBeLessThan(60_000);

    const date = res.midtransOrderId.slice(4, 12);
    const lke = payment.orders.find((o) => o.store.code === "LKE")!;
    const rcl = payment.orders.find((o) => o.store.code === "RCL")!;
    expect(lke.invoiceNumber).toBe(`INV/${date}/LKE/0001`);
    expect(rcl.invoiceNumber).toBe(`INV/${date}/RCL/0001`);
    expect(lke.subtotalAmount).toBe(189000 * 2);
    expect(lke.platformFee).toBe(Math.round(189000 * 2 * 0.03));
    expect(lke.courierCode).toBe("jne");
    expect(lke.serviceLevel).toBe("REG");
    const lkeQuote = quote.groups.find((g) => g.store.id === lkeId)!;
    expect(lke.shippingCost).toBe(lkeQuote.selectedShipping!.cost);
    expect(lke.expiredAt.getTime()).toBe(payment.expiredAt.getTime());
    expect(lke.statusHistory).toEqual([{ status: "PENDING_PAYMENT", at: expect.any(String) }]);
    expect(lke.shippingAddressSnapshot).toMatchObject({ city: "Jakarta Barat", province: "DKI Jakarta", recipientName: "Budi Santoso" });

    expect(lke.items).toHaveLength(1);
    expect(lke.items[0]).toMatchObject({
      variantId: teeM.id,
      productNameSnapshot: teeM.product.name,
      variantLabelSnapshot: "Off-White / M",
      unitPrice: 189000,
      quantity: 2,
      subtotal: 378000,
    });
    expect(lke.items[0].imageUrlSnapshot).toBeTruthy();

    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(58);
    expect(await stockOf("LOKA-BAG-008-EC-OS")).toBe(84);
    expect((await getCart(buyerId)).groups).toEqual([]);
  });

  it("sends item_details that sum exactly to grossAmount", async () => {
    const teeM = await variant("LOKA-TEE-001-OW-M");
    const tote = await variant("LOKA-BAG-008-EC-OS");
    await addToCart(buyerId, teeM.id, 3);
    await addToCart(buyerId, tote.id, 1);
    const res = await createCheckout(buyerId, {
      addressId,
      shipping: { [lkeId]: REG, [rclId]: { courierCode: "sicepat", service: "NEXTDAY" } },
      storeVoucherCodes: { [lkeId]: "HEMAT50K" },
      platformVoucherCode: "LOKABARU",
    });
    expect(snapMock).toHaveBeenCalledTimes(1);
    const arg = snapMock.mock.calls[0][0];
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: res.paymentId } });
    expect(arg.orderId).toBe(res.midtransOrderId);
    expect(arg.grossAmount).toBe(Number(payment.grossAmount));
    expect(arg.expiryHours).toBe(24);
    expect(arg.items.reduce((s, i) => s + i.price * i.quantity, 0)).toBe(arg.grossAmount);
    const ids = arg.items.map((i) => i.id);
    expect(ids).toEqual(expect.arrayContaining(["LOKA-TEE-001-OW-M", "LOKA-BAG-008-EC-OS", "SHIPPING-LKE", "SHIPPING-RCL", "DISCOUNT"]));
    expect(arg.items.find((i) => i.id === "DISCOUNT")!.price).toBe(-100000);
    expect(arg.customer.email).toBe("buyer@loka.id");
  });

  it("applies store + platform vouchers and increments usedCount", async () => {
    const teeM = await variant("LOKA-TEE-001-OW-M");
    const tote = await variant("LOKA-BAG-008-EC-OS");
    await addToCart(buyerId, teeM.id, 3); // 567000 >= 450000
    await addToCart(buyerId, tote.id, 1);
    const input = {
      addressId,
      shipping: { [lkeId]: REG, [rclId]: REG },
      storeVoucherCodes: { [lkeId]: "HEMAT50K" },
      platformVoucherCode: "LOKABARU",
    };
    const quote = await buildCheckoutQuote(buyerId, input);
    expect(quote.errors).toEqual([]);
    const res = await createCheckout(buyerId, input);
    const orders = await prisma.order.findMany({ where: { paymentId: res.paymentId }, include: { store: true } });
    const hemat = await prisma.voucher.findUniqueOrThrow({ where: { code: "HEMAT50K" } });
    const lokabaru = await prisma.voucher.findUniqueOrThrow({ where: { code: "LOKABARU" } });
    const lke = orders.find((o) => o.store.code === "LKE")!;
    const rcl = orders.find((o) => o.store.code === "RCL")!;
    expect(lke.storeDiscount).toBe(50000);
    expect(lke.storeVoucherId).toBe(hemat.id);
    expect(rcl.storeDiscount).toBe(0);
    expect(rcl.storeVoucherId).toBeNull();
    // LOKABARU 15% of 696000 capped at 50000, split proportionally.
    expect(lke.platformDiscount + rcl.platformDiscount).toBe(50000);
    expect(lke.platformDiscount).toBe(37141);
    expect(lke.platformVoucherId).toBe(lokabaru.id);
    expect(rcl.platformVoucherId).toBe(lokabaru.id);
    expect(hemat.usedCount).toBe(1);
    expect(lokabaru.usedCount).toBe(1);
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: res.paymentId } });
    expect(Number(payment.grossAmount)).toBe(quote.grandTotal);
  });

  it("applies GRATISONGKIR as a shipping discount", async () => {
    const teeM = await variant("LOKA-TEE-001-OW-M");
    await addToCart(buyerId, teeM.id, 1);
    const res = await createCheckout(buyerId, { addressId, shipping: { [lkeId]: REG }, platformVoucherCode: "gratisongkir" });
    const [order] = await prisma.order.findMany({ where: { paymentId: res.paymentId } });
    expect(order.shippingDiscount).toBe(Math.min(25000, order.shippingCost));
    expect(order.totalAmount).toBe(order.subtotalAmount + order.shippingCost - order.shippingDiscount);
  });

  it("ignores client-supplied totals and prices from the database", async () => {
    const teeM = await variant("LOKA-TEE-001-OW-M");
    await addToCart(buyerId, teeM.id, 1);
    const raw = { addressId, shipping: { [lkeId]: REG }, total: 1, grandTotal: 1, unitPrice: 1 };
    const parsed = checkoutInputSchema.parse(raw);
    expect(parsed).not.toHaveProperty("total");
    expect(parsed).not.toHaveProperty("grandTotal");
    const res = await createCheckout(buyerId, raw as unknown as typeof parsed);
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: res.paymentId }, include: { orders: true } });
    const order = payment.orders[0];
    expect(order.subtotalAmount).toBe(189000);
    expect(Number(payment.grossAmount)).toBe(189000 + order.shippingCost);
  });

  it("last unit race: exactly one buyer wins, the other finds it sold out (EMPTY)", async () => {
    const teeS = await variant("LOKA-TEE-001-OW-S");
    await prisma.productVariant.update({ where: { id: teeS.id }, data: { stock: 1 } });
    const other = await makeBuyer("buyer2@loka.id");
    await addToCart(buyerId, teeS.id, 1);
    await addToCart(other.id, teeS.id, 1);

    const results = await Promise.allSettled([
      createCheckout(buyerId, { addressId, shipping: { [lkeId]: REG } }),
      createCheckout(other.id, { addressId: other.addressId, shipping: { [lkeId]: REG } }),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(AppError);
    expect((rejected[0].reason as AppError).code).toBe("EMPTY");
    expect(await stockOf("LOKA-TEE-001-OW-S")).toBe(0);
    expect(await prisma.payment.count()).toBe(1);
  });

  it("race under contention: 6 buyers, 2 units -> exactly 2 orders, never oversold", async () => {
    const teeS = await variant("LOKA-TEE-001-OW-S");
    const buyers = [{ id: buyerId, addressId }];
    for (let i = 2; i <= 6; i++) buyers.push(await makeBuyer(`buyer${i}@loka.id`));
    for (const b of buyers) await addToCart(b.id, teeS.id, 1);
    await prisma.productVariant.update({ where: { id: teeS.id }, data: { stock: 2 } });

    const results = await Promise.allSettled(
      buyers.map((b) => createCheckout(b.id, { addressId: b.addressId, shipping: { [lkeId]: REG } })),
    );
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    expect(rejected.map((r) => (r.reason as AppError).code)).toEqual(Array(4).fill("EMPTY"));
    expect(await stockOf("LOKA-TEE-001-OW-S")).toBe(0);
    expect(await prisma.payment.count()).toBe(2);
  });

  it("double submit: one payment, the second attempt gets EMPTY", async () => {
    const teeM = await variant("LOKA-TEE-001-OW-M");
    await addToCart(buyerId, teeM.id, 2);
    const input = { addressId, shipping: { [lkeId]: REG } };
    const results = await Promise.allSettled([createCheckout(buyerId, input), createCheckout(buyerId, input)]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0].reason as AppError).code).toBe("EMPTY");
    expect(await prisma.payment.count()).toBe(1);
    expect(await prisma.order.count()).toBe(1);
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(58);
  });

  it("voucher quota race: the last voucher use goes to one buyer only", async () => {
    await prisma.voucher.update({ where: { code: "LOKABARU" }, data: { quota: 1, usedCount: 0 } });
    const teeM = await variant("LOKA-TEE-001-OW-M");
    const other = await makeBuyer("buyer2@loka.id");
    await addToCart(buyerId, teeM.id, 2);
    await addToCart(other.id, teeM.id, 2);
    const results = await Promise.allSettled([
      createCheckout(buyerId, { addressId, shipping: { [lkeId]: REG }, platformVoucherCode: "LOKABARU" }),
      createCheckout(other.id, { addressId: other.addressId, shipping: { [lkeId]: REG }, platformVoucherCode: "LOKABARU" }),
    ]);
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const err = rejected[0].reason as AppError;
    expect(err.code).toBe("VOUCHER_INVALID");
    expect(err.details).toEqual([{ code: "LOKABARU", reason: "Kuota voucher habis" }]);
    expect(await usedCount("LOKABARU")).toBe(1);
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(58);
    expect(await prisma.payment.count()).toBe(1);
  });

  it("stale stock: rejects OUT_OF_STOCK with requested/available, creates nothing", async () => {
    const teeM = await variant("LOKA-TEE-001-OW-M");
    await addToCart(buyerId, teeM.id, 5);
    await prisma.productVariant.update({ where: { id: teeM.id }, data: { stock: 3 } });
    const err = await expectAppError(createCheckout(buyerId, { addressId, shipping: { [lkeId]: REG } }), "OUT_OF_STOCK");
    expect(err.status).toBe(409);
    expect(err.details).toEqual([{ variantId: teeM.id, name: expect.stringContaining(teeM.product.name), requested: 5, available: 3 }]);
    expect(await prisma.payment.count()).toBe(0);
    expect(await prisma.order.count()).toBe(0);
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(3);
    expect((await getCart(buyerId)).groups[0].items[0].quantity).toBe(5);
  });

  it("inactive product: excluded from quote and checkout, stays in the cart; only line -> EMPTY", async () => {
    const teeM = await variant("LOKA-TEE-001-OW-M");
    const tote = await variant("LOKA-BAG-008-EC-OS");
    await addToCart(buyerId, teeM.id, 1);
    await addToCart(buyerId, tote.id, 1);
    await prisma.product.update({ where: { id: teeM.productId }, data: { status: "ARCHIVED" } });

    const quote = await buildCheckoutQuote(buyerId, { addressId, shipping: { [lkeId]: REG, [rclId]: REG } });
    expect(quote.groups.map((g) => g.store.id)).toEqual([rclId]);
    expect(quote.grandTotal).toBe(quote.groups[0].priced!.total);

    // Mixed cart: the archived line is skipped, like in the quote, and kept in the cart.
    const res = await createCheckout(buyerId, { addressId, shipping: { [rclId]: REG } });
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: res.paymentId }, include: { orders: { include: { items: true } } } });
    expect(Number(payment.grossAmount)).toBe(quote.grandTotal);
    expect(payment.orders.flatMap((o) => o.items.map((i) => i.variantId))).toEqual([tote.id]);
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(60);
    const left = await prisma.cartItem.findMany();
    expect(left.map((i) => i.variantId)).toEqual([teeM.id]);

    // Only the archived line left -> EMPTY.
    await expectAppError(createCheckout(buyerId, { addressId, shipping: { [lkeId]: REG } }), "EMPTY");
    expect(await prisma.payment.count()).toBe(1);
  });

  it("sold-out selected line is skipped: checkout goes ahead for the available line, sold-out line stays in the cart", async () => {
    const teeM = await variant("LOKA-TEE-001-OW-M");
    const tote = await variant("LOKA-BAG-008-EC-OS");
    await addToCart(buyerId, teeM.id, 2);
    await addToCart(buyerId, tote.id, 1);
    await prisma.productVariant.update({ where: { id: teeM.id }, data: { stock: 0 } });

    const quote = await buildCheckoutQuote(buyerId, { addressId, shipping: { [rclId]: REG } });
    expect(quote.groups.map((g) => g.store.id)).toEqual([rclId]);

    const res = await createCheckout(buyerId, { addressId, shipping: { [rclId]: REG } });
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: res.paymentId }, include: { orders: { include: { items: true } } } });
    expect(payment.orders).toHaveLength(1);
    expect(payment.orders[0].storeId).toBe(rclId);
    expect(payment.orders[0].items.map((i) => i.variantId)).toEqual([tote.id]);
    expect(Number(payment.grossAmount)).toBe(quote.grandTotal);
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(0);
    expect(await stockOf("LOKA-BAG-008-EC-OS")).toBe(84);

    const left = await prisma.cartItem.findMany();
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ variantId: teeM.id, quantity: 2, isSelected: true });
  });

  it("TOTAL_CHANGED when a line sells out after the quote; the new total then goes through", async () => {
    const teeM = await variant("LOKA-TEE-001-OW-M");
    const tote = await variant("LOKA-BAG-008-EC-OS");
    await addToCart(buyerId, teeM.id, 2);
    await addToCart(buyerId, tote.id, 1);
    const shipping = { [lkeId]: REG, [rclId]: REG };
    const before = await buildCheckoutQuote(buyerId, { addressId, shipping, platformVoucherCode: "LOKABARU" });
    expect(before.groups).toHaveLength(2);
    expect(before.errors).toEqual([]);

    // The tote sells out after the buyer saw the quote (the voucher stays valid on the tee alone).
    await prisma.productVariant.update({ where: { id: tote.id }, data: { stock: 0 } });
    const err = await expectAppError(
      createCheckout(buyerId, { addressId, shipping, platformVoucherCode: "LOKABARU", expectedGrandTotal: before.grandTotal }),
      "TOTAL_CHANGED",
    );
    expect(err.status).toBe(409);
    expect(err.message).toBe("Total pembayaran berubah. Silakan periksa kembali pesananmu.");
    const after = await buildCheckoutQuote(buyerId, { addressId, shipping, platformVoucherCode: "LOKABARU" });
    expect(after.groups.map((g) => g.store.id)).toEqual([lkeId]);
    expect(after.errors).toEqual([]);
    expect(err.details).toEqual({ previous: before.grandTotal, current: after.grandTotal });
    expect(after.grandTotal).toBeLessThan(before.grandTotal);
    // Nothing reserved or created, cart untouched.
    expect(await prisma.payment.count()).toBe(0);
    expect(await prisma.order.count()).toBe(0);
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(60);
    expect(await usedCount("LOKABARU")).toBe(0);
    expect(await prisma.cartItem.count()).toBe(2);

    // Confirming the new total succeeds with only the available line.
    const res = await createCheckout(buyerId, {
      addressId,
      shipping,
      platformVoucherCode: "LOKABARU",
      expectedGrandTotal: after.grandTotal,
    });
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: res.paymentId }, include: { orders: { include: { items: true } } } });
    expect(Number(payment.grossAmount)).toBe(after.grandTotal);
    expect(payment.orders.flatMap((o) => o.items.map((i) => i.variantId))).toEqual([teeM.id]);
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(58);
    expect(await usedCount("LOKABARU")).toBe(1);
    expect((await prisma.cartItem.findMany()).map((i) => i.variantId)).toEqual([tote.id]);
  });

  it("expectedGrandTotal is optional and validated as a non-negative integer", async () => {
    expect(checkoutInputSchema.safeParse({ addressId, shipping: {} }).success).toBe(true);
    expect(checkoutInputSchema.safeParse({ addressId, shipping: {}, expectedGrandTotal: 1000 }).success).toBe(true);
    for (const bad of [-1, 1.5, "1000"]) {
      expect(checkoutInputSchema.safeParse({ addressId, shipping: {}, expectedGrandTotal: bad }).success).toBe(false);
    }
  });

  it("all selected lines sold out -> EMPTY, nothing created, lines stay in the cart", async () => {
    const teeM = await variant("LOKA-TEE-001-OW-M");
    await addToCart(buyerId, teeM.id, 1);
    await prisma.productVariant.update({ where: { id: teeM.id }, data: { stock: 0 } });
    await expectAppError(createCheckout(buyerId, { addressId, shipping: { [lkeId]: REG } }), "EMPTY");
    expect(await prisma.payment.count()).toBe(0);
    expect(await prisma.cartItem.count()).toBe(1);
  });

  it("EMPTY when the buyer has no cart or nothing selected", async () => {
    await expectAppError(createCheckout(buyerId, { addressId, shipping: {} }), "EMPTY");
    const teeM = await variant("LOKA-TEE-001-OW-M");
    await addToCart(buyerId, teeM.id, 1);
    await prisma.cartItem.updateMany({ data: { isSelected: false } });
    await expectAppError(createCheckout(buyerId, { addressId, shipping: { [lkeId]: REG } }), "EMPTY");
  });

  it("rejects another user's address with INVALID_ADDRESS", async () => {
    const teeM = await variant("LOKA-TEE-001-OW-M");
    await addToCart(buyerId, teeM.id, 1);
    const other = await makeBuyer("buyer2@loka.id");
    await expectAppError(createCheckout(buyerId, { addressId: other.addressId, shipping: { [lkeId]: REG } }), "INVALID_ADDRESS");
    await expectAppError(createCheckout(buyerId, { addressId: "not-a-uuid", shipping: { [lkeId]: REG } }), "INVALID_ADDRESS");
    await expectAppError(buildCheckoutQuote(buyerId, { addressId: other.addressId }), "INVALID_ADDRESS");
    expect(await prisma.payment.count()).toBe(0);
  });

  it("rejects missing or unavailable shipping with INVALID_SHIPPING", async () => {
    const teeM = await variant("LOKA-TEE-001-OW-M");
    const tote = await variant("LOKA-BAG-008-EC-OS");
    await addToCart(buyerId, teeM.id, 1);
    await addToCart(buyerId, tote.id, 1);
    await expectAppError(createCheckout(buyerId, { addressId, shipping: { [lkeId]: REG } }), "INVALID_SHIPPING");

    // Surabaya is outside Jabodetabek/Jabar: INSTANT is not offered.
    const sby = await createAddress(buyerId, { ...otherAddress, province: "Jawa Timur", city: "Surabaya", district: "Gubeng", postalCode: "60281" });
    const quote = await buildCheckoutQuote(buyerId, { addressId: sby.id });
    expect(quote.groups[0].shippingOptions.some((o) => o.service === "INSTANT")).toBe(false);
    await expectAppError(
      createCheckout(buyerId, { addressId: sby.id, shipping: { [lkeId]: { courierCode: "jne", service: "INSTANT" }, [rclId]: REG } }),
      "INVALID_SHIPPING",
    );
    expect(await prisma.payment.count()).toBe(0);
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(60);
  });

  it("rejects unknown or ineligible vouchers with VOUCHER_INVALID", async () => {
    const teeM = await variant("LOKA-TEE-001-OW-M");
    await addToCart(buyerId, teeM.id, 1); // 189000 < HEMAT50K minimum
    const shipping = { [lkeId]: REG };
    const unknown = await expectAppError(createCheckout(buyerId, { addressId, shipping, platformVoucherCode: "NGAWUR" }), "VOUCHER_INVALID");
    expect(unknown.details).toEqual([{ code: "NGAWUR", reason: "Voucher tidak ditemukan" }]);
    const minimum = await expectAppError(
      createCheckout(buyerId, { addressId, shipping, storeVoucherCodes: { [lkeId]: "HEMAT50K" } }),
      "VOUCHER_INVALID",
    );
    expect((minimum.details as { code: string }[])[0].code).toBe("HEMAT50K");
    // A store voucher used as the platform voucher is out of scope.
    await expectAppError(createCheckout(buyerId, { addressId, shipping, platformVoucherCode: "HEMAT50K" }), "VOUCHER_INVALID");
    expect(await prisma.payment.count()).toBe(0);
    expect(await usedCount("HEMAT50K")).toBe(0);
  });

  it("gateway failure cancels the payment and restores stock and vouchers", async () => {
    snapMock.mockRejectedValueOnce(new Error("Midtrans Snap error 500"));
    const teeM = await variant("LOKA-TEE-001-OW-M");
    await addToCart(buyerId, teeM.id, 2); // 378000 >= LOKABARU minimum
    const err = await expectAppError(
      createCheckout(buyerId, { addressId, shipping: { [lkeId]: REG }, platformVoucherCode: "LOKABARU" }),
      "PAYMENT_GATEWAY",
    );
    expect(err.status).toBe(502);
    const payment = await prisma.payment.findFirstOrThrow({ include: { orders: true } });
    expect(payment.status).toBe("CANCELLED");
    expect(payment.snapToken).toBeNull();
    expect(payment.orders).toHaveLength(1);
    expect(payment.orders[0].status).toBe("CANCELLED");
    expect(payment.orders[0].statusHistory).toEqual([
      { status: "PENDING_PAYMENT", at: expect.any(String) },
      { status: "CANCELLED", at: expect.any(String), note: expect.any(String) },
    ]);
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(60);
    expect(await usedCount("LOKABARU")).toBe(0);
    // The buyer keeps their cart.
    const cart = await getCart(buyerId);
    expect(cart.groups).toHaveLength(1);
    expect(cart.groups[0].items).toEqual([
      expect.objectContaining({ variantId: teeM.id, quantity: 2, isSelected: true }),
    ]);
  });

  it("gateway failure keeps a line the buyer re-added meanwhile (no duplicate)", async () => {
    const teeM = await variant("LOKA-TEE-001-OW-M");
    const tote = await variant("LOKA-BAG-008-EC-OS");
    await addToCart(buyerId, teeM.id, 2);
    await addToCart(buyerId, tote.id, 1);
    snapMock.mockImplementationOnce(async () => {
      await addToCart(buyerId, teeM.id, 1);
      throw new Error("Midtrans Snap error 503");
    });
    await expectAppError(createCheckout(buyerId, { addressId, shipping: { [lkeId]: REG, [rclId]: REG } }), "PAYMENT_GATEWAY");
    const items = (await getCart(buyerId)).groups.flatMap((g) => g.items);
    expect(items).toHaveLength(2);
    expect(items.find((i) => i.variantId === teeM.id)!.quantity).toBe(1);
    expect(items.find((i) => i.variantId === tote.id)!.quantity).toBe(1);
  });

  it("production with mock payments refuses checkout before reserving anything", async () => {
    const teeM = await variant("LOKA-TEE-001-OW-M");
    await addToCart(buyerId, teeM.id, 2);
    vi.stubEnv("NODE_ENV", "production");
    try {
      const err = await expectAppError(createCheckout(buyerId, { addressId, shipping: { [lkeId]: REG } }), "PAYMENT_GATEWAY");
      expect(err.status).toBe(503);
      expect(err.message).toBe("Pembayaran belum dikonfigurasi");
    } finally {
      vi.unstubAllEnvs();
    }
    expect(snapMock).not.toHaveBeenCalled();
    expect(await prisma.payment.count()).toBe(0);
    expect(await prisma.order.count()).toBe(0);
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(60);
    expect((await getCart(buyerId)).groups[0].items[0].quantity).toBe(2);
  });

  it("rejects a zero grand total with VOUCHER_INVALID before reserving stock", async () => {
    await prisma.voucher.createMany({
      data: [
        { code: "GRATIS100", scope: "STORE", storeId: lkeId, discountType: "FIXED", discountValue: 10_000_000, quota: 10 },
        { code: "ONGKIRFULL", scope: "PLATFORM", discountType: "SHIPPING_FIXED", discountValue: 10_000_000, quota: 10 },
      ],
    });
    const teeM = await variant("LOKA-TEE-001-OW-M");
    await addToCart(buyerId, teeM.id, 1);
    const err = await expectAppError(
      createCheckout(buyerId, {
        addressId,
        shipping: { [lkeId]: REG },
        storeVoucherCodes: { [lkeId]: "GRATIS100" },
        platformVoucherCode: "ONGKIRFULL",
      }),
      "VOUCHER_INVALID",
    );
    expect(err.message).toBe("Total pembayaran tidak valid");
    expect(await prisma.payment.count()).toBe(0);
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(60);
  });
});

describe("checkout quote", () => {
  beforeEach(async () => {
    await resetDb();
    buyerId = (await prisma.user.findUniqueOrThrow({ where: { email: "buyer@loka.id" } })).id;
    lkeId = (await prisma.store.findUniqueOrThrow({ where: { code: "LKE" } })).id;
    rclId = (await prisma.store.findUniqueOrThrow({ where: { code: "RCL" } })).id;
  });

  it("uses the default address and leaves groups unpriced until shipping is chosen", async () => {
    const teeM = await variant("LOKA-TEE-001-OW-M");
    const tote = await variant("LOKA-BAG-008-EC-OS");
    await addToCart(buyerId, teeM.id, 2);
    await addToCart(buyerId, tote.id, 1);

    const quote = await buildCheckoutQuote(buyerId, {});
    expect(quote.address?.city).toBe("Jakarta Barat");
    expect(quote.groups).toHaveLength(2);
    for (const g of quote.groups) {
      expect(g.shippingOptions.length).toBeGreaterThan(0);
      expect(g.selectedShipping).toBeNull();
      expect(g.priced).toBeNull();
    }
    expect(quote.grandTotal).toBe(0);
    const lke = quote.groups.find((g) => g.store.id === lkeId)!;
    expect(lke.weightGram).toBe(teeM.product.weightGram * 2);

    const partial = await buildCheckoutQuote(buyerId, { shipping: { [lkeId]: REG } });
    const pl = partial.groups.find((g) => g.store.id === lkeId)!;
    expect(pl.priced).not.toBeNull();
    expect(pl.priced!.subtotal).toBe(378000);
    expect(pl.priced!.shippingCost).toBe(pl.selectedShipping!.cost);
    expect(partial.groups.find((g) => g.store.id === rclId)!.priced).toBeNull();
    expect(partial.grandTotal).toBe(pl.priced!.total);
  });

  it("returns voucher problems as errors instead of throwing", async () => {
    const teeM = await variant("LOKA-TEE-001-OW-M");
    await addToCart(buyerId, teeM.id, 1);
    const quote = await buildCheckoutQuote(buyerId, {
      shipping: { [lkeId]: REG },
      storeVoucherCodes: { [lkeId]: "HEMAT50K" },
      platformVoucherCode: "NGAWUR",
    });
    expect(quote.errors).toEqual(
      expect.arrayContaining([
        { code: "NGAWUR", reason: "Voucher tidak ditemukan" },
        { code: "HEMAT50K", reason: expect.stringContaining("Minimal belanja") },
      ]),
    );
    expect(quote.groups[0].priced!.storeDiscount).toBe(0);
  });

  it("returns a null address and no options for a user without addresses", async () => {
    const u = await prisma.user.create({ data: { email: "noaddr@loka.id", fullName: "Tanpa Alamat" } });
    const teeM = await variant("LOKA-TEE-001-OW-M");
    await addToCart(u.id, teeM.id, 1);
    const quote = await buildCheckoutQuote(u.id, {});
    expect(quote.address).toBeNull();
    expect(quote.groups[0].shippingOptions).toEqual([]);
    expect(quote.grandTotal).toBe(0);
  });
});
