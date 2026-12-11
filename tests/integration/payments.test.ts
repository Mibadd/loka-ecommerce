import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/midtrans/client", async (orig) => {
  const actual = await orig<typeof import("@/lib/midtrans/client")>();
  return { ...actual, getTransactionStatus: vi.fn(actual.getTransactionStatus) };
});

import { resetDb } from "../setup/db";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { addToCart } from "@/lib/cart";
import { createCheckout, type ShippingChoice } from "@/lib/checkout";
import { buildSignedNotification, getTransactionStatus } from "@/lib/midtrans/client";
import { computeSignature } from "@/lib/midtrans/signature";
import type { MidtransNotification } from "@/lib/midtrans/types";
import {
  applyPaymentNotification,
  getPaymentForUser,
  refreshPaymentFromGateway,
  simulatePayment,
  transitionPayment,
} from "@/lib/payments";
import { expireOverduePayments } from "@/lib/jobs/expire-orders";
import { POST as webhookPOST } from "@/app/api/webhooks/midtrans/route";
import { GET as cronGET } from "@/app/api/cron/expire-orders/route";

process.env.MIDTRANS_MODE = "mock";

const statusMock = vi.mocked(getTransactionStatus);
const REG: ShippingChoice = { courierCode: "jne", service: "REG" };

let buyerId: string;
let addressId: string;
let lkeId: string;
let rclId: string;

const variantId = async (sku: string) => (await prisma.productVariant.findUniqueOrThrow({ where: { sku } })).id;
const stockOf = async (sku: string) => (await prisma.productVariant.findUniqueOrThrow({ where: { sku } })).stock;
const usedCount = async (code: string) => (await prisma.voucher.findUniqueOrThrow({ where: { code } })).usedCount;
const loadPayment = (id: string) =>
  prisma.payment.findUniqueOrThrow({ where: { id }, include: { orders: { orderBy: { invoiceNumber: "asc" } } } });

/** Two stores (tee x2 from LKE, tote x1 from RCL) with the LOKABARU platform voucher. */
async function checkout(opts: { voucher?: boolean } = {}) {
  await addToCart(buyerId, await variantId("LOKA-TEE-001-OW-M"), 2);
  await addToCart(buyerId, await variantId("LOKA-BAG-008-EC-OS"), 1);
  const res = await createCheckout(buyerId, {
    addressId,
    shipping: { [lkeId]: REG, [rclId]: REG },
    ...(opts.voucher ? { platformVoucherCode: "LOKABARU" } : {}),
  });
  const payment = await prisma.payment.findUniqueOrThrow({ where: { id: res.paymentId } });
  return { ...res, grossAmount: Number(payment.grossAmount), expiredAt: payment.expiredAt };
}

const notify = (p: { midtransOrderId: string; grossAmount: number }, transactionStatus: string, fraudStatus?: string) =>
  buildSignedNotification({ orderId: p.midtransOrderId, grossAmount: p.grossAmount, transactionStatus, fraudStatus });

async function expectAppError(p: Promise<unknown>, code: string): Promise<AppError> {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(AppError);
  expect((err as AppError).code).toBe(code);
  return err as AppError;
}

describe("payments", () => {
  beforeEach(async () => {
    await resetDb();
    statusMock.mockClear();
    buyerId = (await prisma.user.findUniqueOrThrow({ where: { email: "buyer@loka.id" } })).id;
    addressId = (await prisma.address.findFirstOrThrow({ where: { userId: buyerId, isDefault: true } })).id;
    lkeId = (await prisma.store.findUniqueOrThrow({ where: { code: "LKE" } })).id;
    rclId = (await prisma.store.findUniqueOrThrow({ where: { code: "RCL" } })).id;
  });

  it("settlement: payment SETTLEMENT with paidAt, every sub-order PAID, history appended", async () => {
    const co = await checkout();
    const n = { ...notify(co, "settlement"), transaction_id: "trx-123", payment_type: "bank_transfer" };
    const res = await applyPaymentNotification(n);
    expect(res).toEqual({ httpStatus: 200, result: "processed" });

    const payment = await loadPayment(co.paymentId);
    expect(payment.status).toBe("SETTLEMENT");
    expect(payment.paidAt).toBeInstanceOf(Date);
    expect(payment.midtransTransactionId).toBe("trx-123");
    expect(payment.paymentType).toBe("bank_transfer");
    expect(payment.rawResponse).toMatchObject({ order_id: co.midtransOrderId, transaction_status: "settlement" });
    expect(payment.orders).toHaveLength(2);
    for (const o of payment.orders) {
      expect(o.status).toBe("PAID");
      expect(o.paidAt).toBeInstanceOf(Date);
      expect(o.statusHistory).toEqual([
        { status: "PENDING_PAYMENT", at: expect.any(String) },
        { status: "PAID", at: expect.any(String), note: expect.any(String) },
      ]);
    }
    const logs = await prisma.webhookLog.findMany();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      midtransOrderId: co.midtransOrderId,
      transactionStatus: "settlement",
      signatureValid: true,
      httpStatus: 200,
    });
  });

  it("transitionPayment waits for a concurrent order write and keeps its statusHistory entry", async () => {
    const co = await checkout();
    const orderId = (await loadPayment(co.paymentId)).orders[0].id;
    const sellerEntry = { status: "PENDING_PAYMENT", at: "2026-12-10T00:00:00.000Z", note: "concurrent" };
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let locked!: () => void;
    const gotLock = new Promise<void>((r) => (locked = r));
    const writer = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
      locked();
      await held;
      const cur = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
      await tx.order.update({
        where: { id: orderId },
        data: { statusHistory: [...(cur.statusHistory as object[]), sellerEntry] },
      });
    });
    await gotLock;
    const transition = prisma.$transaction((tx) =>
      transitionPayment(tx, co.paymentId, { payment: "SETTLEMENT", order: "PAID" }, "Pembayaran diterima"),
    );
    await new Promise((r) => setTimeout(r, 400));
    release();
    await Promise.all([writer, transition]);
    const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(o.status).toBe("PAID");
    expect((o.statusHistory as { note?: string }[]).map((h) => h.note)).toEqual([undefined, "concurrent", "Pembayaran diterima"]);
  });

  it("duplicate settlement is ignored: stock unchanged, one log row per call", async () => {
    const co = await checkout();
    await applyPaymentNotification(notify(co, "settlement"));
    const stock = await stockOf("LOKA-TEE-001-OW-M");
    const res = await applyPaymentNotification(notify(co, "settlement"));
    expect(res).toEqual({ httpStatus: 200, result: "ignored" });
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(stock);
    const payment = await loadPayment(co.paymentId);
    for (const o of payment.orders) expect(o.statusHistory).toHaveLength(2);
    expect(await prisma.webhookLog.count()).toBe(2);
    expect((await prisma.webhookLog.findMany({ orderBy: { processedAt: "asc" } }))[1].note).toBe("DUPLICATE");

    // A different, not-allowed transition is IGNORED (not DUPLICATE) and changes nothing.
    expect(await applyPaymentNotification(notify(co, "expire"))).toEqual({ httpStatus: 200, result: "ignored" });
    expect((await loadPayment(co.paymentId)).status).toBe("SETTLEMENT");
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(stock);
    expect(await prisma.webhookLog.findFirstOrThrow({ where: { transactionStatus: "expire" } })).toMatchObject({ note: "IGNORED" });
  });

  it("settlement after DENIED is a late settlement too", async () => {
    const co = await checkout();
    expect(await applyPaymentNotification(notify(co, "deny"))).toEqual({ httpStatus: 200, result: "processed" });
    const res = await applyPaymentNotification(notify(co, "settlement"));
    expect(res).toEqual({ httpStatus: 200, result: "late_settlement" });
    const payment = await loadPayment(co.paymentId);
    expect(payment.status).toBe("DENIED");
    expect(payment.orders.every((o) => o.status === "CANCELLED")).toBe(true);
    expect(await prisma.webhookLog.findFirstOrThrow({ where: { transactionStatus: "settlement" } })).toMatchObject({
      note: "LATE_SETTLEMENT",
    });
  });

  it("wrong signature: 403, nothing changes, logged with signatureValid=false", async () => {
    const co = await checkout();
    const n = { ...notify(co, "settlement"), signature_key: "f".repeat(128) };
    const res = await applyPaymentNotification(n);
    expect(res).toEqual({ httpStatus: 403, result: "invalid_signature" });
    expect((await loadPayment(co.paymentId)).status).toBe("PENDING");
    const logs = await prisma.webhookLog.findMany();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ signatureValid: false, httpStatus: 403, midtransOrderId: co.midtransOrderId });
  });

  it("forged oversized payload: 403, stored payload truncated to 1 KB", async () => {
    const co = await checkout();
    const n = { ...notify(co, "settlement"), signature_key: "x", junk: "A".repeat(50 * 1024) };
    expect(await applyPaymentNotification(n)).toEqual({ httpStatus: 403, result: "invalid_signature" });
    const [log] = await prisma.webhookLog.findMany();
    const stored = log.payloadJson as { truncated: boolean; preview: string };
    expect(stored.truncated).toBe(true);
    expect(stored.preview.length).toBe(1024);
    expect((await loadPayment(co.paymentId)).status).toBe("PENDING");
  });

  it("forged payload with NUL characters: 403 and exactly one log row", async () => {
    const co = await checkout();
    const n = {
      ...notify(co, "settlement"),
      order_id: `${co.midtransOrderId}\u0000`,
      signature_key: "x\u0000",
      ["k\u0000"]: "v\u0000\uD800",
    };
    expect(await applyPaymentNotification(n)).toEqual({ httpStatus: 403, result: "invalid_signature" });
    const logs = await prisma.webhookLog.findMany();
    expect(logs).toHaveLength(1);
    expect(logs[0].midtransOrderId).toBe(co.midtransOrderId);
    expect(logs[0].payloadJson).toMatchObject({ k: "v\uFFFD", signature_key: "x" });
  });

  it("production with mock keys fails closed: 503 mock_disabled, nothing changes", async () => {
    const co = await checkout();
    vi.stubEnv("NODE_ENV", "production");
    try {
      const res = await applyPaymentNotification(notify(co, "settlement"));
      expect(res).toEqual({ httpStatus: 503, result: "mock_disabled" });
      const viaRoute = await webhookPOST(
        new Request("http://localhost/api/webhooks/midtrans", { method: "POST", body: JSON.stringify(notify(co, "settlement")) }),
      );
      expect(viaRoute.status).toBe(503);
      expect(await viaRoute.json()).toEqual({ result: "mock_disabled" });
    } finally {
      vi.unstubAllEnvs();
    }
    const payment = await loadPayment(co.paymentId);
    expect(payment.status).toBe("PENDING");
    expect(payment.orders.every((o) => o.status === "PENDING_PAYMENT")).toBe(true);
    const logs = await prisma.webhookLog.findMany();
    expect(logs).toHaveLength(2);
    expect(logs.every((l) => l.note === "MOCK_DISABLED" && l.httpStatus === 503)).toBe(true);
  });

  it("unknown order_id: 404 and logged", async () => {
    await checkout();
    const res = await applyPaymentNotification(notify({ midtransOrderId: "PAY-20990101-9999", grossAmount: 1000 }, "settlement"));
    expect(res).toEqual({ httpStatus: 404, result: "not_found" });
    const logs = await prisma.webhookLog.findMany();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ midtransOrderId: "PAY-20990101-9999", signatureValid: true, httpStatus: 404 });
  });

  it("gross_amount mismatch: 400 amount_mismatch, no status change, logged", async () => {
    const co = await checkout();
    const statusCode = "200";
    const n: MidtransNotification = {
      order_id: co.midtransOrderId,
      status_code: statusCode,
      gross_amount: "1.00",
      signature_key: computeSignature(co.midtransOrderId, statusCode, "1.00", "mock-server-key"),
      transaction_status: "settlement",
    };
    const res = await applyPaymentNotification(n);
    expect(res).toEqual({ httpStatus: 400, result: "amount_mismatch" });
    const payment = await loadPayment(co.paymentId);
    expect(payment.status).toBe("PENDING");
    expect(payment.orders.every((o) => o.status === "PENDING_PAYMENT")).toBe(true);
    const logs = await prisma.webhookLog.findMany();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ signatureValid: true, httpStatus: 400 });
  });

  it("unknown transaction_status: 200 ignored and logged", async () => {
    const co = await checkout();
    const res = await applyPaymentNotification(notify(co, "authorize"));
    expect(res).toEqual({ httpStatus: 200, result: "ignored" });
    expect((await loadPayment(co.paymentId)).status).toBe("PENDING");
    expect(await prisma.webhookLog.count()).toBe(1);
  });

  it("expire restores stock and voucher; a late settlement does not revive the orders", async () => {
    const before = { tee: await stockOf("LOKA-TEE-001-OW-M"), tote: await stockOf("LOKA-BAG-008-EC-OS") };
    const co = await checkout({ voucher: true });
    expect(await usedCount("LOKABARU")).toBe(1);
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(before.tee - 2);

    expect(await applyPaymentNotification(notify(co, "expire"))).toEqual({ httpStatus: 200, result: "processed" });
    let payment = await loadPayment(co.paymentId);
    expect(payment.status).toBe("EXPIRED");
    expect(payment.orders.every((o) => o.status === "EXPIRED")).toBe(true);
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(before.tee);
    expect(await stockOf("LOKA-BAG-008-EC-OS")).toBe(before.tote);
    expect(await usedCount("LOKABARU")).toBe(0);

    const late = await applyPaymentNotification(notify(co, "settlement"));
    expect(late).toEqual({ httpStatus: 200, result: "late_settlement" });
    payment = await loadPayment(co.paymentId);
    expect(payment.status).toBe("EXPIRED");
    expect(payment.paidAt).toBeNull();
    expect(payment.orders.every((o) => o.status === "EXPIRED")).toBe(true);
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(before.tee);
    const lateLog = await prisma.webhookLog.findFirstOrThrow({ where: { transactionStatus: "settlement" } });
    expect(lateLog).toMatchObject({ note: "LATE_SETTLEMENT", httpStatus: 200, signatureValid: true });
    expect(await prisma.webhookLog.count()).toBe(2);
  });

  it("capture + challenge holds the payment; a later settlement pays the orders", async () => {
    const co = await checkout();
    expect(await applyPaymentNotification(notify(co, "capture", "challenge"))).toEqual({ httpStatus: 200, result: "processed" });
    let payment = await loadPayment(co.paymentId);
    expect(payment.status).toBe("CHALLENGE");
    expect(payment.orders.every((o) => o.status === "PENDING_PAYMENT")).toBe(true);

    expect(await applyPaymentNotification(notify(co, "settlement"))).toEqual({ httpStatus: 200, result: "processed" });
    payment = await loadPayment(co.paymentId);
    expect(payment.status).toBe("SETTLEMENT");
    expect(payment.orders.every((o) => o.status === "PAID")).toBe(true);
  });

  it("expireOverduePayments: 15-minute grace, restores stock, leaves paid payments alone", async () => {
    const before = await stockOf("LOKA-TEE-001-OW-M");
    const co = await checkout();
    const plus = (min: number) => new Date(co.expiredAt.getTime() + min * 60_000);

    expect(await expireOverduePayments(plus(5))).toBe(0);
    expect((await loadPayment(co.paymentId)).status).toBe("PENDING");

    const now = plus(16);
    expect(await expireOverduePayments(now)).toBe(1);
    const payment = await loadPayment(co.paymentId);
    expect(payment.status).toBe("EXPIRED");
    for (const o of payment.orders) {
      expect(o.status).toBe("EXPIRED");
      expect(o.statusHistory).toEqual([
        { status: "PENDING_PAYMENT", at: expect.any(String) },
        { status: "EXPIRED", at: now.toISOString(), note: "Batas waktu pembayaran habis" },
      ]);
    }
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(before);
    expect(await expireOverduePayments(now)).toBe(0);

    // A paid payment past its deadline is never touched.
    const paid = await checkout();
    await applyPaymentNotification(notify(paid, "settlement"));
    const stockPaid = await stockOf("LOKA-TEE-001-OW-M");
    expect(await expireOverduePayments(new Date(paid.expiredAt.getTime() + 60 * 60_000))).toBe(0);
    expect((await loadPayment(paid.paymentId)).status).toBe("SETTLEMENT");
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(stockPaid);
  });

  it("getPaymentForUser: owner gets the view, anyone else NOT_FOUND", async () => {
    const co = await checkout();
    const view = await getPaymentForUser(buyerId, co.paymentId);
    expect(view).toMatchObject({
      id: co.paymentId,
      midtransOrderId: co.midtransOrderId,
      status: "PENDING",
      grossAmount: co.grossAmount,
      paidAt: null,
      snapToken: co.snapToken,
      mode: "mock",
    });
    expect(view.expiredAt).toEqual(co.expiredAt);
    expect(view.orders).toHaveLength(2);
    expect(view.orders.map((o) => o.storeName).sort()).toEqual(
      (await prisma.store.findMany({ where: { id: { in: [lkeId, rclId] } } })).map((s) => s.name).sort(),
    );
    expect(view.orders.reduce((s, o) => s + o.total, 0)).toBe(co.grossAmount);
    expect(view.orders.every((o) => o.status === "PENDING_PAYMENT" && o.invoiceNumber.startsWith("INV/"))).toBe(true);

    const other = await prisma.user.create({ data: { email: "other@loka.id", fullName: "Orang Lain", role: "BUYER" } });
    await expectAppError(getPaymentForUser(other.id, co.paymentId), "NOT_FOUND");
    await expectAppError(getPaymentForUser(buyerId, "not-a-uuid"), "NOT_FOUND");
    await expectAppError(getPaymentForUser(buyerId, "00000000-0000-4000-8000-000000000000"), "NOT_FOUND");
  });

  it("getPaymentForUser expires an overdue PENDING payment on read (same 15-minute grace), once", async () => {
    const before = await stockOf("LOKA-TEE-001-OW-M");
    const beforeTote = await stockOf("LOKA-BAG-008-EC-OS");
    const co = await checkout({ voucher: true });
    expect(await usedCount("LOKABARU")).toBe(1);

    // Within the grace window: still PENDING, nothing released.
    await prisma.payment.update({ where: { id: co.paymentId }, data: { expiredAt: new Date(Date.now() - 5 * 60_000) } });
    expect((await getPaymentForUser(buyerId, co.paymentId)).status).toBe("PENDING");
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(before - 2);

    // Past the grace window: the owner's read expires it.
    await prisma.payment.update({ where: { id: co.paymentId }, data: { expiredAt: new Date(Date.now() - 16 * 60_000) } });
    const view = await getPaymentForUser(buyerId, co.paymentId);
    expect(view.status).toBe("EXPIRED");
    expect(view.orders.every((o) => o.status === "EXPIRED")).toBe(true);
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(before);
    expect(await stockOf("LOKA-BAG-008-EC-OS")).toBe(beforeTote);
    expect(await usedCount("LOKABARU")).toBe(0);

    // Reading again (or in parallel) never restores twice.
    const again = await Promise.all([getPaymentForUser(buyerId, co.paymentId), getPaymentForUser(buyerId, co.paymentId)]);
    expect(again.map((v) => v.status)).toEqual(["EXPIRED", "EXPIRED"]);
    expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(before);
    expect(await stockOf("LOKA-BAG-008-EC-OS")).toBe(beforeTote);
    expect(await expireOverduePayments()).toBe(0);
    const history = (await loadPayment(co.paymentId)).orders[0].statusHistory as { status: string }[];
    expect(history.filter((h) => h.status === "EXPIRED")).toHaveLength(1);

    // Someone else's read does not touch it either way.
    const other = await checkout();
    await prisma.payment.update({ where: { id: other.paymentId }, data: { expiredAt: new Date(Date.now() - 16 * 60_000) } });
    const stranger = await prisma.user.create({ data: { email: "stranger@loka.id", fullName: "Orang Lain", role: "BUYER" } });
    await expectAppError(getPaymentForUser(stranger.id, other.paymentId), "NOT_FOUND");
    expect((await loadPayment(other.paymentId)).status).toBe("PENDING");
  });

  it("simulatePayment: owner only, settles or expires through the signed webhook path", async () => {
    const co = await checkout();
    const other = await prisma.user.create({ data: { email: "other@loka.id", fullName: "Orang Lain", role: "BUYER" } });
    await expectAppError(simulatePayment(other.id, co.paymentId, "settlement"), "NOT_FOUND");
    expect(await prisma.webhookLog.count()).toBe(0);

    const res = await simulatePayment(buyerId, co.paymentId, "settlement");
    expect(res.result).toBe("processed");
    expect(res.payment.status).toBe("SETTLEMENT");
    expect(res.payment.orders.every((o) => o.status === "PAID")).toBe(true);
    expect(await prisma.webhookLog.count()).toBe(1);

    const co2 = await checkout();
    const exp = await simulatePayment(buyerId, co2.paymentId, "expire");
    expect(exp.payment.status).toBe("EXPIRED");
  });

  describe("concurrency", () => {
    it("two parallel settlements: one processed, one ignored, both logged", async () => {
      const co = await checkout();
      const stock = await stockOf("LOKA-TEE-001-OW-M");
      const results = await Promise.all([
        applyPaymentNotification(notify(co, "settlement")),
        applyPaymentNotification(notify(co, "settlement")),
      ]);
      expect(results.map((r) => r.result).sort()).toEqual(["ignored", "processed"]);
      expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(stock);
      const payment = await loadPayment(co.paymentId);
      expect(payment.status).toBe("SETTLEMENT");
      for (const o of payment.orders) expect(o.statusHistory).toHaveLength(2);
      expect(await prisma.webhookLog.count()).toBe(2);
    });

    it.each([["webhook first"], ["expiry first"]])(
      "settlement racing the expiry job (%s): PAID with stock reserved, or EXPIRED with LATE_SETTLEMENT",
      async (order) => {
        const before = await stockOf("LOKA-TEE-001-OW-M");
        const co = await checkout();
        const reserved = await stockOf("LOKA-TEE-001-OW-M");
        const runExpiry = () => expireOverduePayments(new Date(co.expiredAt.getTime() + 16 * 60_000));
        const runWebhook = () => applyPaymentNotification(notify(co, "settlement"));
        const [n, expired] =
          order === "webhook first"
            ? await Promise.all([runWebhook(), runExpiry()])
            : await Promise.all([runExpiry(), runWebhook()]).then(([e, w]) => [w, e] as const);
        const payment = await loadPayment(co.paymentId);
        if (payment.status === "SETTLEMENT") {
          expect(expired).toBe(0);
          expect(n.result).toBe("processed");
          expect(payment.orders.every((o) => o.status === "PAID")).toBe(true);
          expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(reserved);
        } else {
          expect(payment.status).toBe("EXPIRED");
          expect(expired).toBe(1);
          expect(n.result).toBe("late_settlement");
          expect(payment.orders.every((o) => o.status === "EXPIRED")).toBe(true);
          expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(before);
          expect(await prisma.webhookLog.count({ where: { note: "LATE_SETTLEMENT" } })).toBe(1);
        }
        console.info(`[race] ${order} -> ${payment.status}`);
      },
    );
  });

  describe("refreshPaymentFromGateway", () => {
    const saved = { mode: process.env.MIDTRANS_MODE, key: process.env.MIDTRANS_SERVER_KEY };
    afterEach(() => {
      process.env.MIDTRANS_MODE = saved.mode;
      process.env.MIDTRANS_SERVER_KEY = saved.key;
    });

    it("mock mode: returns the view without calling the gateway", async () => {
      const co = await checkout();
      const view = await refreshPaymentFromGateway(buyerId, co.paymentId);
      expect(view.status).toBe("PENDING");
      expect(statusMock).not.toHaveBeenCalled();
    });

    it("sandbox mode: applies the Status API body as a verified notification", async () => {
      const co = await checkout();
      const co2 = await checkout();
      process.env.MIDTRANS_MODE = "sandbox";
      process.env.MIDTRANS_SERVER_KEY = "SB-Mid-server-TEST";
      statusMock.mockImplementationOnce(async (orderId) =>
        buildSignedNotification({ orderId, grossAmount: co.grossAmount, transactionStatus: "settlement" }),
      );
      const view = await refreshPaymentFromGateway(buyerId, co.paymentId);
      expect(statusMock).toHaveBeenCalledWith(co.midtransOrderId);
      expect(view.mode).toBe("sandbox");
      expect(view.status).toBe("SETTLEMENT");

      // A body signed with another key is rejected like any forged webhook.
      statusMock.mockImplementationOnce(async (orderId) => ({
        ...buildSignedNotification({ orderId, grossAmount: co2.grossAmount, transactionStatus: "settlement" }),
        signature_key: computeSignature(orderId, "200", `${co2.grossAmount}.00`, "wrong-key"),
      }));
      expect((await refreshPaymentFromGateway(buyerId, co2.paymentId)).status).toBe("PENDING");
      expect(await prisma.webhookLog.count({ where: { signatureValid: false } })).toBe(1);

      const other = await prisma.user.create({ data: { email: "other@loka.id", fullName: "Orang Lain", role: "BUYER" } });
      statusMock.mockClear();
      await expectAppError(refreshPaymentFromGateway(other.id, co2.paymentId), "NOT_FOUND");
      expect(statusMock).not.toHaveBeenCalled();
    });
  });

  describe("expire-on-read in sandbox mode reconciles with the gateway first", () => {
    const saved = { mode: process.env.MIDTRANS_MODE, key: process.env.MIDTRANS_SERVER_KEY };
    afterEach(() => {
      process.env.MIDTRANS_MODE = saved.mode;
      process.env.MIDTRANS_SERVER_KEY = saved.key;
      statusMock.mockReset();
    });

    /** A two-store checkout whose deadline passed 16 minutes ago (beyond the grace), in sandbox mode. */
    async function overdueSandboxPayment() {
      const before = { tee: await stockOf("LOKA-TEE-001-OW-M"), tote: await stockOf("LOKA-BAG-008-EC-OS") };
      const co = await checkout();
      await prisma.payment.update({ where: { id: co.paymentId }, data: { expiredAt: new Date(Date.now() - 16 * 60_000) } });
      process.env.MIDTRANS_MODE = "sandbox";
      process.env.MIDTRANS_SERVER_KEY = "SB-Mid-server-TEST";
      statusMock.mockReset();
      return { co, before };
    }
    const lateLogs = () => prisma.webhookLog.count({ where: { note: "LATE_SETTLEMENT" } });

    it("read: gateway says settlement -> SETTLEMENT/PAID, stock stays reserved, no LATE_SETTLEMENT", async () => {
      const { co, before } = await overdueSandboxPayment();
      statusMock.mockImplementation(async (orderId) =>
        buildSignedNotification({ orderId, grossAmount: co.grossAmount, transactionStatus: "settlement" }),
      );
      const view = await getPaymentForUser(buyerId, co.paymentId);
      expect(statusMock).toHaveBeenCalledWith(co.midtransOrderId);
      expect(view.status).toBe("SETTLEMENT");
      expect(view.orders.every((o) => o.status === "PAID")).toBe(true);
      expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(before.tee - 2);
      expect(await stockOf("LOKA-BAG-008-EC-OS")).toBe(before.tote - 1);
      expect(await lateLogs()).toBe(0);
    });

    it("read: gateway still pending -> EXPIRED and stock released once", async () => {
      const { co, before } = await overdueSandboxPayment();
      statusMock.mockImplementation(async (orderId) =>
        buildSignedNotification({ orderId, grossAmount: co.grossAmount, transactionStatus: "pending" }),
      );
      expect((await getPaymentForUser(buyerId, co.paymentId)).status).toBe("EXPIRED");
      expect((await getPaymentForUser(buyerId, co.paymentId)).status).toBe("EXPIRED");
      expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(before.tee);
      expect(await stockOf("LOKA-BAG-008-EC-OS")).toBe(before.tote);
      // Once expired, reads no longer ask the gateway.
      expect(statusMock).toHaveBeenCalledTimes(1);
    });

    it("read: gateway unknown transaction (404 -> null) -> EXPIRED", async () => {
      const { co } = await overdueSandboxPayment();
      statusMock.mockResolvedValue(null);
      expect((await getPaymentForUser(buyerId, co.paymentId)).status).toBe("EXPIRED");
    });

    it("read: Status API failure -> stays PENDING (left to the cron), nothing released", async () => {
      const { co, before } = await overdueSandboxPayment();
      statusMock.mockRejectedValue(new Error("timeout"));
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
      try {
        expect((await getPaymentForUser(buyerId, co.paymentId)).status).toBe("PENDING");
      } finally {
        errSpy.mockRestore();
      }
      expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(before.tee - 2);
    });

    it("Cek Status: refresh applies a late-arriving settlement instead of expiring first", async () => {
      const { co, before } = await overdueSandboxPayment();
      statusMock.mockImplementation(async (orderId) =>
        buildSignedNotification({ orderId, grossAmount: co.grossAmount, transactionStatus: "settlement" }),
      );
      const view = await refreshPaymentFromGateway(buyerId, co.paymentId);
      expect(view.status).toBe("SETTLEMENT");
      expect(statusMock).toHaveBeenCalledTimes(1);
      expect(await stockOf("LOKA-TEE-001-OW-M")).toBe(before.tee - 2);
      expect(await lateLogs()).toBe(0);
    });

    it("Cek Status: gateway pending -> EXPIRED; gateway failure -> PAYMENT_GATEWAY and still PENDING", async () => {
      const first = await overdueSandboxPayment();
      statusMock.mockImplementation(async (orderId) =>
        buildSignedNotification({ orderId, grossAmount: first.co.grossAmount, transactionStatus: "pending" }),
      );
      expect((await refreshPaymentFromGateway(buyerId, first.co.paymentId)).status).toBe("EXPIRED");

      process.env.MIDTRANS_MODE = "mock";
      const second = await overdueSandboxPayment();
      statusMock.mockRejectedValue(new Error("timeout"));
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
      try {
        await expectAppError(refreshPaymentFromGateway(buyerId, second.co.paymentId), "PAYMENT_GATEWAY");
      } finally {
        errSpy.mockRestore();
      }
      expect((await loadPayment(second.co.paymentId)).status).toBe("PENDING");
    });
  });

  describe("routes", () => {
    const savedSecret = process.env.CRON_SECRET;
    afterEach(() => {
      process.env.CRON_SECRET = savedSecret;
    });

    it("webhook route responds with { result } and the matching HTTP status", async () => {
      const co = await checkout();
      const post = (body: unknown) =>
        webhookPOST(
          new Request("http://localhost/api/webhooks/midtrans", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: typeof body === "string" ? body : JSON.stringify(body),
          }),
        );
      const forged = await post({ ...notify(co, "settlement"), signature_key: "x" });
      expect(forged.status).toBe(403);
      expect(await forged.json()).toEqual({ result: "invalid_signature" });

      const ok = await post(notify(co, "settlement"));
      expect(ok.status).toBe(200);
      expect(await ok.json()).toEqual({ result: "processed" });

      const bad = await post("not json");
      expect(bad.status).toBe(400);
      expect(await bad.json()).toEqual({ result: "invalid_payload" });
      const arr = await post([1, 2]);
      expect(arr.status).toBe(400);
      const huge = await post("x".repeat(40 * 1024));
      expect(huge.status).toBe(400);
      const invalid = await prisma.webhookLog.findMany({ where: { note: "INVALID_PAYLOAD" }, orderBy: { processedAt: "asc" } });
      expect(invalid).toHaveLength(3);
      expect(invalid.every((l) => l.httpStatus === 400 && l.midtransOrderId === "" && l.transactionStatus === "")).toBe(true);
      expect(invalid[0].payloadJson).toBe("not json");
      expect(invalid[1].payloadJson).toEqual([1, 2]);
      expect(invalid[2].payloadJson).toMatchObject({ truncated: true });
      expect((invalid[2].payloadJson as { preview: string }).preview.length).toBe(1024);
      expect(await prisma.webhookLog.count()).toBe(5);
    });

    it("cron route requires the bearer secret", async () => {
      const get = (auth?: string) =>
        cronGET(new Request("http://localhost/api/cron/expire-orders", { headers: auth ? { Authorization: auth } : {} }));
      process.env.CRON_SECRET = "s3cret";
      expect((await get()).status).toBe(401);
      expect((await get("Bearer nope")).status).toBe(401);
      const ok = await get("Bearer s3cret");
      expect(ok.status).toBe(200);
      expect(await ok.json()).toEqual({ expired: 0 });

      process.env.CRON_SECRET = "";
      expect((await get("Bearer ")).status).toBe(401);
      expect((await get("Bearer undefined")).status).toBe(401);
    });
  });
});
