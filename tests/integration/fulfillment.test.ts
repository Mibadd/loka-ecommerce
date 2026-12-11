import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ZodError } from "zod";
vi.mock("@/lib/session", () => ({ requireUser: vi.fn() }));
import { resetDb } from "../setup/db";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { addToCart } from "@/lib/cart";
import { createCheckout } from "@/lib/checkout";
import { transitionPayment } from "@/lib/payments";
import { listOrders } from "@/lib/orders";
import {
  acceptOrder,
  advanceOrder,
  AUTO_COMPLETE_MS,
  confirmReceived,
  demoAdvance,
  rejectOrder,
  SELLER_RESPONSE_MS,
  shipOrder,
} from "@/lib/fulfillment";
import { visibleEvents, type TrackingEvent } from "@/lib/tracking";
import { advanceDueOrders } from "@/lib/jobs/advance-orders";
import { POST as demoPost } from "@/app/api/demo/advance-order/route";

process.env.MIDTRANS_MODE = "mock";

const HOUR = 3600_000;
const T = new Date("2026-12-10T00:00:00Z");

let buyerId: string;
let lkeId: string;
let kduId: string;
const SKU = "LOKA-TEE-001-OW-M";

/** Holds the order row lock while the competitors start, so they provably queue behind it. */
async function overlap<T>(orderId: string, start: () => Promise<T>[]): Promise<PromiseSettledResult<T>[]> {
  let running: Promise<T>[] = [];
  await prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
      running = start();
      await new Promise((r) => setTimeout(r, 300));
    },
    { timeout: 10000 },
  );
  return Promise.allSettled(running);
}

/** One paid LKE order (qty 2), PAID at T. */
async function paidOrder(sku = SKU, qty = 2, storeCode = "LKE") {
  const addressId = (await prisma.address.findFirstOrThrow({ where: { userId: buyerId, isDefault: true } })).id;
  const store = await prisma.store.findUniqueOrThrow({ where: { code: storeCode } });
  const v = await prisma.productVariant.findUniqueOrThrow({ where: { sku } });
  await addToCart(buyerId, v.id, qty);
  const co = await createCheckout(buyerId, { addressId, shipping: { [store.id]: { courierCode: "jne", service: "REG" } } });
  await prisma.$transaction((tx) =>
    transitionPayment(tx, co.paymentId, { payment: "SETTLEMENT", order: "PAID" }, "test", { paidAt: T }, T),
  );
  const order = await prisma.order.findFirstOrThrow({ where: { paymentId: co.paymentId } });
  return order;
}

const reload = (id: string) => prisma.order.findUniqueOrThrow({ where: { id }, include: { shipment: true } });
const stockOf = async (sku: string) => (await prisma.productVariant.findUniqueOrThrow({ where: { sku } })).stock;
const history = async (id: string) =>
  ((await reload(id)).statusHistory as { status: string; at: string; note?: string }[]).map((h) => h.status);

async function shipped(now = T) {
  const o = await paidOrder();
  await acceptOrder(lkeId, o.id, now);
  await shipOrder(lkeId, o.id, { simulatePickup: true }, now);
  return reload(o.id);
}

describe("fulfillment", () => {
  beforeEach(async () => {
    await resetDb();
    buyerId = (await prisma.user.findUniqueOrThrow({ where: { email: "buyer@loka.id" } })).id;
    lkeId = (await prisma.store.findUniqueOrThrow({ where: { code: "LKE" } })).id;
    kduId = (await prisma.store.findUniqueOrThrow({ where: { code: "KDU" } })).id;
  });
  afterEach(() => vi.unstubAllEnvs());

  it("accept moves PAID to PROCESSING once; foreign store gets NOT_FOUND", async () => {
    const o = await paidOrder();
    await expect(acceptOrder(kduId, o.id, T)).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    await expect(acceptOrder(lkeId, "nope", T)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await acceptOrder(lkeId, o.id, T);
    const r = await reload(o.id);
    expect(r.status).toBe("PROCESSING");
    expect(r.acceptedAt?.getTime()).toBe(T.getTime());
    await expect(acceptOrder(lkeId, o.id, T)).rejects.toMatchObject({
      code: "INVALID_STATE",
      status: 409,
      message: "Status pesanan sudah berubah. Muat ulang halaman.",
    });
  });

  it("reject restores stock, refunds in full and keeps voucher quota", async () => {
    const before = await stockOf(SKU);
    const o = await paidOrder();
    expect(await stockOf(SKU)).toBe(before - 2);
    await rejectOrder(lkeId, o.id, { reason: "OUT_OF_STOCK", note: "habis di gudang" }, T);
    const r = await reload(o.id);
    expect(r.status).toBe("CANCELLED");
    expect(r.refundAmount).toBe(r.totalAmount);
    expect(r.cancelledBy).toBe("SELLER");
    expect(r.cancelReason).toBe("Stok habis: habis di gudang");
    expect(await stockOf(SKU)).toBe(before);
    const last = (r.statusHistory as { note: string }[]).at(-1)!;
    expect(last.note).toMatch(/^Dana Rp[\d.]+ dikembalikan ke pembeli \(simulasi\)$/);
    await expect(rejectOrder(lkeId, o.id, { reason: "OTHER" }, T)).rejects.toMatchObject({ code: "INVALID_STATE" });
    await expect(rejectOrder(lkeId, o.id, { reason: "OTHER", note: "x".repeat(201) }, T)).rejects.toBeInstanceOf(ZodError);
    await expect(rejectOrder(kduId, o.id, { reason: "OTHER" }, T)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("ship with simulatePickup creates a shipment with 4 events", async () => {
    const o = await paidOrder();
    await expect(shipOrder(lkeId, o.id, { simulatePickup: true }, T)).rejects.toMatchObject({ code: "INVALID_STATE" });
    await acceptOrder(lkeId, o.id, T);
    await expect(shipOrder(lkeId, o.id, { trackingNumber: "ab-1" }, T)).rejects.toBeInstanceOf(ZodError);
    await expect(shipOrder(kduId, o.id, { simulatePickup: true }, T)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await shipOrder(lkeId, o.id, { simulatePickup: true }, T);
    const r = await reload(o.id);
    expect(r.status).toBe("SHIPPED");
    expect(r.shipment?.status).toBe("IN_TRANSIT");
    expect(r.shipment?.trackingNumber).toMatch(/^JNE\d{12}$/);
    expect(r.shipment?.trackingHistory).toHaveLength(4);
    expect(r.shipment!.plannedDeliveryAt!.getTime()).toBeGreaterThan(T.getTime());
    expect(r.shipment?.shippedAt?.getTime()).toBe(T.getTime());
  });

  it("ship accepts a custom tracking number", async () => {
    const o = await paidOrder();
    await acceptOrder(lkeId, o.id, T);
    await shipOrder(lkeId, o.id, { trackingNumber: "JNE12345XYZ" }, T);
    expect((await reload(o.id)).shipment?.trackingNumber).toBe("JNE12345XYZ");
  });

  it("advance delivers at plannedDeliveryAt then completes 48h later with escrow and soldCount", async () => {
    const s = await shipped();
    const planned = s.shipment!.plannedDeliveryAt!;
    const product = await prisma.product.findFirstOrThrow({ where: { variants: { some: { sku: SKU } } } });
    const soldBefore = product.soldCount;
    const balBefore = (await prisma.store.findUniqueOrThrow({ where: { id: lkeId } })).walletBalance;

    expect(await advanceOrder(s.id, new Date(planned.getTime() - 1))).toBe("SHIPPED");
    expect(await advanceOrder(s.id, planned)).toBe("DELIVERED");
    const d = await reload(s.id);
    expect(d.shipment?.status).toBe("DELIVERED");
    expect(d.shipment?.deliveredAt?.getTime()).toBe(planned.getTime());
    expect(d.autoCompleteAt?.getTime()).toBe(planned.getTime() + AUTO_COMPLETE_MS);

    const at = new Date(planned.getTime() + AUTO_COMPLETE_MS);
    expect(await advanceOrder(s.id, at)).toBe("COMPLETED");
    const c = await reload(s.id);
    expect(c.completedBy).toBe("SYSTEM");
    expect(c.completedAt?.getTime()).toBe(at.getTime());
    const h = await history(s.id);
    expect(h.slice(-3)).toEqual(["SHIPPED", "DELIVERED", "COMPLETED"]);
    const rows = await prisma.walletTransaction.findMany({ where: { orderId: s.id, type: "ESCROW_RELEASE" } });
    expect(rows).toHaveLength(1);
    const after = await prisma.store.findUniqueOrThrow({ where: { id: lkeId } });
    const all = await prisma.walletTransaction.aggregate({ where: { orderId: s.id }, _sum: { amount: true } });
    const full = await reload(s.id);
    expect(after.walletBalance - balBefore).toBe(BigInt(full.subtotalAmount - full.storeDiscount - full.platformFee));
    expect(after.walletBalance - balBefore).toBe(all._sum.amount);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).soldCount).toBe(soldBefore + 2);
    // idempotent afterwards
    expect(await advanceOrder(s.id, new Date(at.getTime() + HOUR))).toBe("COMPLETED");
    expect(await prisma.walletTransaction.count({ where: { orderId: s.id, type: "ESCROW_RELEASE" } })).toBe(1);
  });

  it("one advance call applies all due rules in a loop", async () => {
    const s = await shipped();
    const far = new Date(s.shipment!.plannedDeliveryAt!.getTime() + AUTO_COMPLETE_MS + HOUR);
    expect(await advanceOrder(s.id, far)).toBe("COMPLETED");
    expect((await history(s.id)).slice(-2)).toEqual(["DELIVERED", "COMPLETED"]);
  });

  it("confirmReceived from SHIPPED completes with DELIVERED then COMPLETED", async () => {
    const s = await shipped();
    const stranger = await prisma.user.create({ data: { email: "x@loka.id", fullName: "X", role: "BUYER" } });
    await expect(confirmReceived(stranger.id, s.id, T)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const now = new Date(T.getTime() + HOUR);
    await confirmReceived(buyerId, s.id, now);
    const r = await reload(s.id);
    expect(r.status).toBe("COMPLETED");
    expect(r.completedBy).toBe("BUYER");
    expect(r.shipment?.status).toBe("DELIVERED");
    expect(r.shipment?.deliveredAt?.getTime()).toBe(now.getTime());
    expect((await history(s.id)).slice(-2)).toEqual(["DELIVERED", "COMPLETED"]);
    expect(await prisma.walletTransaction.count({ where: { orderId: s.id, type: "ESCROW_RELEASE" } })).toBe(1);
    await expect(confirmReceived(buyerId, s.id, now)).resolves.toBeUndefined();
    expect(await prisma.walletTransaction.count({ where: { orderId: s.id, type: "ESCROW_RELEASE" } })).toBe(1);
  });

  it("confirmReceived from SHIPPED leaves no tracking event after the confirm time", async () => {
    const s = await shipped();
    const now = new Date(T.getTime() + HOUR);
    await confirmReceived(buyerId, s.id, now);
    const shipment = await prisma.shipment.findUniqueOrThrow({ where: { orderId: s.id } });
    const later = visibleEvents(shipment.trackingHistory as unknown as TrackingEvent[], new Date(now.getTime() + 3 * 24 * HOUR));
    expect(later.every((e) => Date.parse(e.at) <= now.getTime())).toBe(true);
    expect(later[0]).toMatchObject({ status: "DELIVERED", description: "Paket diterima", at: now.toISOString() });
    expect(later.filter((e) => e.status === "DELIVERED")).toHaveLength(1);
  });

  it("confirmReceived rejects wrong states", async () => {
    const o = await paidOrder();
    await expect(confirmReceived(buyerId, o.id, T)).rejects.toMatchObject({ code: "INVALID_STATE" });
  });

  it("auto-cancels a PAID order the seller ignored for 48h", async () => {
    const before = await stockOf(SKU);
    const o = await paidOrder();
    expect(await advanceOrder(o.id, new Date(T.getTime() + SELLER_RESPONSE_MS))).toBe("PAID");
    expect(await advanceOrder(o.id, new Date(T.getTime() + SELLER_RESPONSE_MS + 1))).toBe("CANCELLED");
    const r = await reload(o.id);
    expect(r.cancelledBy).toBe("SYSTEM");
    expect(r.cancelReason).toBe("Penjual tidak merespons dalam 48 jam");
    expect(r.refundAmount).toBe(r.totalAmount);
    expect(await stockOf(SKU)).toBe(before);
  });

  it("accept after the 48h deadline fails with INVALID_STATE and the auto-cancel persists", async () => {
    const before = await stockOf(SKU);
    const o = await paidOrder();
    const late = new Date(T.getTime() + SELLER_RESPONSE_MS + 1);
    await expect(acceptOrder(lkeId, o.id, late)).rejects.toMatchObject({ code: "INVALID_STATE", status: 409 });
    const r = await reload(o.id);
    expect(r.status).toBe("CANCELLED");
    expect(r.cancelledBy).toBe("SYSTEM");
    expect(await stockOf(SKU)).toBe(before);
  });

  it("accept racing auto-cancel past the deadline: always CANCELLED, stock restored once", async () => {
    const before = await stockOf(SKU);
    const o = await paidOrder();
    const late = new Date(T.getTime() + SELLER_RESPONSE_MS + 1);
    const r = await overlap<unknown>(o.id, () => [acceptOrder(lkeId, o.id, late), advanceOrder(o.id, late)]);
    const final = await reload(o.id);
    expect(final.status).toBe("CANCELLED");
    expect(final.cancelledBy).toBe("SYSTEM");
    expect(await stockOf(SKU)).toBe(before);
    expect(r.filter((x) => x.status === "rejected")).toHaveLength(1);
    expect((r.find((x) => x.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ code: "INVALID_STATE" });
    expect((await history(o.id)).filter((x) => x === "CANCELLED")).toHaveLength(1);
  });

  it("confirmReceived past plannedDeliveryAt records deliveredAt = plannedDeliveryAt", async () => {
    const s = await shipped();
    const planned = s.shipment!.plannedDeliveryAt!;
    await confirmReceived(buyerId, s.id, new Date(planned.getTime() + HOUR));
    const r = await reload(s.id);
    expect(r.status).toBe("COMPLETED");
    expect(r.shipment?.deliveredAt?.getTime()).toBe(planned.getTime());
    expect((await history(s.id)).slice(-2)).toEqual(["DELIVERED", "COMPLETED"]);
  });

  it("reject racing auto-cancel restores stock exactly once", async () => {
    const before = await stockOf(SKU);
    const o = await paidOrder();
    const late = new Date(T.getTime() + SELLER_RESPONSE_MS + 1);
    await overlap<unknown>(o.id, () => [rejectOrder(lkeId, o.id, { reason: "OTHER" }, late), advanceOrder(o.id, late)]);
    expect((await reload(o.id)).status).toBe("CANCELLED");
    expect(await stockOf(SKU)).toBe(before);
  });

  it("confirmReceived racing auto-complete releases escrow exactly once", async () => {
    const s = await shipped();
    const planned = s.shipment!.plannedDeliveryAt!;
    await advanceOrder(s.id, planned);
    const due = new Date(planned.getTime() + AUTO_COMPLETE_MS);
    const product = await prisma.product.findFirstOrThrow({ where: { variants: { some: { sku: SKU } } } });
    const sold = product.soldCount;
    const r = await overlap<unknown>(s.id, () => [confirmReceived(buyerId, s.id, due), advanceOrder(s.id, due)]);
    expect((await reload(s.id)).status).toBe("COMPLETED");
    expect(r.every((x) => x.status === "fulfilled")).toBe(true);
    expect(await prisma.walletTransaction.count({ where: { orderId: s.id, type: "ESCROW_RELEASE" } })).toBe(1);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).soldCount).toBe(sold + 2);
  });

  it("advanceDueOrders processes due orders and returns the count", async () => {
    const stale = await paidOrder();
    const s = await shipped();
    const fresh = await paidOrder("LOKA-TEE-001-OW-M", 1);
    const now = new Date(s.shipment!.plannedDeliveryAt!.getTime() + 1);
    // `fresh` was paid at T too, so make it recent.
    await prisma.order.update({ where: { id: fresh.id }, data: { paidAt: new Date(now.getTime() - HOUR) } });
    await prisma.order.update({ where: { id: stale.id }, data: { paidAt: new Date(now.getTime() - 3 * 24 * HOUR) } });
    expect(await advanceDueOrders(now)).toBe(2);
    expect((await reload(stale.id)).status).toBe("CANCELLED");
    expect((await reload(s.id)).status).toBe("DELIVERED");
    expect((await reload(fresh.id)).status).toBe("PAID");
    expect(await advanceDueOrders(now)).toBe(0);
  });

  it("listOrders applies due auto-completion on read", async () => {
    const s = await shipped();
    await advanceOrder(s.id, s.shipment!.plannedDeliveryAt!);
    await prisma.order.update({ where: { id: s.id }, data: { autoCompleteAt: new Date(Date.now() - 1000) } });
    expect(await listOrders(buyerId, "shipped")).toHaveLength(0);
    const done = await listOrders(buyerId, "completed");
    expect(done.map((o) => o.id)).toContain(s.id);
    expect((await reload(s.id)).completedBy).toBe("SYSTEM");
  });

  it("demoAdvance courier steps through events then delivers; skip48h completes", async () => {
    const s = await shipped();
    const stranger = await prisma.user.create({ data: { email: "y@loka.id", fullName: "Y", role: "BUYER" } });
    await expect(demoAdvance(stranger.id, s.id, "courier", T)).rejects.toMatchObject({ code: "NOT_FOUND" });
    // events 2..4 are future relative to T: three clicks, event 1 is already at T.
    const now = new Date(T.getTime() + 1);
    await demoAdvance(buyerId, s.id, "courier", now);
    expect(((await reload(s.id)).shipment!.trackingHistory as { at: string }[]).filter((e) => Date.parse(e.at) <= now.getTime())).toHaveLength(2);
    await demoAdvance(buyerId, s.id, "courier", now);
    expect((await reload(s.id)).status).toBe("SHIPPED");
    await demoAdvance(buyerId, s.id, "courier", now);
    expect((await reload(s.id)).status).toBe("DELIVERED");
    await demoAdvance(buyerId, s.id, "skip48h", now);
    expect((await reload(s.id)).status).toBe("COMPLETED");
    await expect(demoAdvance(buyerId, s.id, "courier", now)).rejects.toMatchObject({ code: "INVALID_STATE" });
  });

  it("demoAdvance courier with every event already past advances the order", async () => {
    const s = await shipped();
    const past = new Date(s.shipment!.plannedDeliveryAt!.getTime() + 1);
    const r = await demoAdvance(buyerId, s.id, "courier", past);
    expect(r.status).toBe("DELIVERED");
  });

  it("demoAdvance skip48h on PAID auto-cancels; store owner is allowed", async () => {
    const o = await paidOrder();
    const owner = await prisma.store.findUniqueOrThrow({ where: { id: lkeId } });
    await demoAdvance(owner.ownerId, o.id, "skip48h", T);
    expect((await reload(o.id)).status).toBe("CANCELLED");
  });

  describe("demo route", () => {
    const call = (body: unknown) =>
      demoPost(new Request("http://x/api/demo/advance-order", { method: "POST", body: JSON.stringify(body) }));

    it("is 404 in production without DEMO_MODE", async () => {
      const o = await paidOrder();
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("DEMO_MODE", "");
      const res = await call({ orderId: o.id, step: "skip48h" });
      expect(res.status).toBe(404);
      expect((await reload(o.id)).status).toBe("PAID");
    });

    it("works for the buyer and hides orders from strangers when DEMO_MODE is true", async () => {
      const o = await paidOrder();
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("DEMO_MODE", "true");
      const stranger = await prisma.user.create({ data: { email: "z@loka.id", fullName: "Z", role: "BUYER" } });
      vi.mocked(requireUser).mockResolvedValue({ id: stranger.id, role: "BUYER", email: "z@loka.id", name: "Z" });
      expect((await call({ orderId: o.id, step: "skip48h" })).status).toBe(404);
      vi.mocked(requireUser).mockResolvedValue({ id: buyerId, role: "BUYER", email: "buyer@loka.id", name: "B" });
      const res = await call({ orderId: o.id, step: "skip48h" });
      expect(res.status).toBe(200);
      expect(((await res.json()) as { status: string }).status).toBe("CANCELLED");
      expect((await call({ orderId: "bad", step: "skip48h" })).status).toBe(422);
    });
  });
});
